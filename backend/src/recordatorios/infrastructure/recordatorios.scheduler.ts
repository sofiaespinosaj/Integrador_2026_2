import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { EvaluarRecordatoriosUseCase } from '../application/evaluar-recordatorios.use-case.js';

@Injectable()
export class RecordatoriosScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(RecordatoriosScheduler.name);

  constructor(private readonly evaluarUseCase: EvaluarRecordatoriosUseCase) {}

  onApplicationBootstrap(): void {
    // Al levantar el servidor, programa la primera evaluación sin bloquear el arranque HTTP
    void this.ejecutar();
  }

  /**
   * Cron Job programado: Se ejecuta diariamente a las 8:00 a.m. hora Colombia (America/Bogota)
   * para evaluar a qué clientes les corresponde un recordatorio según su historial y el pronóstico del día.
   */
  @Cron('0 8 * * *', { name: 'recordatorios-predictivos', timeZone: 'America/Bogota' })
  async ejecutar(): Promise<void> {
    try {
      this.logger.log('[CRON] Iniciando ciclo de recordatorios predictivos...');
      const resultado = await this.evaluarUseCase.ejecutar();
      this.logger.log(
        `[CRON] Ciclo completado. Generados: ${resultado.recordatoriosGenerados}, Pospuestos por lluvia: ${resultado.recordatoriosPospuestosClima}`,
      );
    } catch (error) {
      this.logger.error(
        `[CRON] Error en la ejecución de recordatorios predictivos: ${(error as Error).message}`,
      );
    }
  }
}

