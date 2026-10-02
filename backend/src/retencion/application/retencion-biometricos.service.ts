import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DiditApiClient } from '../../didit/infrastructure/didit-api.client.js';
import { RetencionRepository } from './retencion.repository.js';

const DIA_MS = 24 * 60 * 60 * 1000;

export interface ResumenRetencion {
  procesadas: number;
  completas: number;
  conError: number;
}

// Borra las fotos de cédula y rostro cuando la verificación cumple el plazo (RF-20 a RF-22, design.md §5.6).
@Injectable()
export class RetencionBiometricosService {
  private readonly logger = new Logger(RetencionBiometricosService.name);
  private readonly dias: number;

  constructor(
    private readonly repo: RetencionRepository,
    private readonly didit: DiditApiClient,
    config: ConfigService,
  ) {
    this.dias = Number(config.get<string>('RETENCION_BIOMETRICOS_DIAS') ?? 30);
    if (!Number.isInteger(this.dias) || this.dias < 1) {
      throw new Error('RETENCION_BIOMETRICOS_DIAS debe ser un número entero de días mayor que 0');
    }
  }

  // Procesa todo lo vencido hasta `ahora`, no solo lo del día: se pone al día si el backend estuvo apagado.
  async ejecutar(ahora = new Date()): Promise<ResumenRetencion> {
    const corte = new Date(ahora.getTime() - this.dias * DIA_MS);
    const vencidas = await this.repo.vencidas(corte);
    let completas = 0;
    let conError = 0;

    for (const v of vencidas) {
      try {
        // Lo nuestro se borra siempre, aunque falle Didit.
        await this.repo.borrarFotoVerificacion(v.id);
        await this.repo.borrarFotosPerfil(v.userId, corte);
        await this.repo.borrarArchivosIdentidad(v.userId);

        if (v.diditSessionId) {
          try {
            await this.didit.deleteSession(v.diditSessionId);
          } catch (error) {
            // Sin fotos_eliminadas_at: se reintenta en la siguiente ejecución (RF-22).
            await this.repo.marcar(v.id, { borradoError: codigoDe(error) });
            this.logger.warn(`Retención: Didit no borró la sesión de la verificación ${v.id} (${codigoDe(error)})`);
            conError++;
            continue;
          }
        }

        // No cambia resultado ni rostro_verificado: la verificación sigue constando (CA-13).
        await this.repo.marcar(v.id, {
          fotosEliminadasAt: ahora,
          borradoDiditAt: v.diditSessionId ? ahora : undefined,
          borradoError: null,
        });
        completas++;
      } catch (error) {
        this.logger.error(`Retención: falló la verificación ${v.id} (${codigoDe(error)})`);
        conError++;
      }
    }

    // Solo conteos: sin URLs ni datos personales.
    this.logger.log(
      `Retención: ${vencidas.length} verificaciones procesadas (${completas} completas, ${conError} con error)`,
    );
    return { procesadas: vencidas.length, completas, conError };
  }
}

function codigoDe(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 200);
}
