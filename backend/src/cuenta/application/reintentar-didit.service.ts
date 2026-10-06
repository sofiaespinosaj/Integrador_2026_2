import { Injectable, Logger } from '@nestjs/common';
import { CuentaRepository } from './cuenta.repository.js';
import { DiditBorradoGateway } from './didit-borrado.gateway.js';

export interface ResumenReintentoDidit {
  solicitudes: number;
  confirmadas: number;
  conError: number;
}

// Reintenta los borrados pendientes en Didit de las solicitudes de eliminación y revocación (RF-83). Cada sesión
// confirmada (200 o 404) sale de la lista; un fallo suma un intento y, a los 7 días, pide atención del administrador
// (lo decide la función SQL fallo_didit). Se repite en cada ejecución hasta confirmar.
@Injectable()
export class ReintentarDiditService {
  private readonly logger = new Logger(ReintentarDiditService.name);

  constructor(
    private readonly repo: CuentaRepository,
    private readonly didit: DiditBorradoGateway,
  ) {}

  async ejecutar(): Promise<ResumenReintentoDidit> {
    const pendientes = await this.repo.solicitudesConDiditPendiente();
    let confirmadas = 0;
    let conError = 0;

    for (const solicitud of pendientes) {
      let fallo: string | null = null;
      for (const sesion of solicitud.sesiones) {
        try {
          await this.didit.borrarSesion(sesion);
          await this.repo.confirmarSesionDidit(solicitud.id, sesion);
          confirmadas++;
        } catch (error) {
          fallo = (error instanceof Error ? error.message : String(error)).slice(0, 200);
        }
      }
      if (fallo !== null) {
        conError++;
        await this.repo.falloDidit(solicitud.id, fallo).catch(() => undefined);
      }
    }

    // Solo conteos: sin ids de solicitud, de sesión ni datos personales.
    this.logger.log(
      `Borrado pendiente en Didit: ${pendientes.length} solicitudes (${confirmadas} sesiones confirmadas, ${conError} con error)`,
    );
    return { solicitudes: pendientes.length, confirmadas, conError };
  }
}
