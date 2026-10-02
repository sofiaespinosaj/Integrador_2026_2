import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { RetencionBiometricosService } from './application/retencion-biometricos.service.js';

// Corre todos los días a las 3 a. m. de Colombia y también al arrancar, porque el backend
// todavía corre en un computador que no siempre está encendido (DD-6).
@Injectable()
export class RetencionScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(RetencionScheduler.name);

  constructor(private readonly retencion: RetencionBiometricosService) {}

  // Sin await: el arranque de la API no espera a la retención.
  onApplicationBootstrap(): void {
    void this.correr();
  }

  @Cron('0 3 * * *', { name: 'retencion-biometricos', timeZone: 'America/Bogota' })
  async correr(): Promise<void> {
    try {
      await this.retencion.ejecutar();
    } catch (error) {
      // Se reintenta en la siguiente ejecución; sin datos personales en el log.
      this.logger.error(`Retención: no se pudo ejecutar (${error instanceof Error ? error.message : String(error)})`);
    }
  }
}
