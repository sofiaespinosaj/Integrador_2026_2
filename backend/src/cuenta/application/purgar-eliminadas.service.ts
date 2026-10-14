import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CuentaRepository } from './cuenta.repository.js';

// Los access tokens de una cuenta eliminada siguen siendo válidos hasta que vencen; por eso la marca de «eliminada»
// se conserva la duración del JWT + 1 día. Mientras no se confirme el valor configurado en Supabase: 8 días.
const DIAS_POR_OMISION = 8;

@Injectable()
export class PurgarEliminadasService {
  private readonly logger = new Logger(PurgarEliminadasService.name);
  private readonly dias: number;

  constructor(
    private readonly repo: CuentaRepository,
    config: ConfigService,
  ) {
    this.dias = Number(config.get<string>('CUENTA_MARCA_DIAS') ?? DIAS_POR_OMISION);
    if (!Number.isInteger(this.dias) || this.dias < 1) {
      throw new Error('CUENTA_MARCA_DIAS debe ser un número entero de días mayor que 0');
    }
  }

  async ejecutar(): Promise<{ purgadas: number }> {
    const purgadas = await this.repo.purgarEliminadas(this.dias);
    this.logger.log(`Marcas de cuentas eliminadas purgadas: ${purgadas}`);
    return { purgadas };
  }
}
