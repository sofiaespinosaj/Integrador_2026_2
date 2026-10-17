import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { DetectorDanos } from '../application/detector-danos.js';
import type { ProcesadorReportes } from '../application/procesador-reportes.service.js';

// HU15 · T16b · RH15-08 — Barrido de arranque: al iniciar el backend se retoman los reportes que se quedaron «generando» (se reinició el contenedor a
// mitad de un análisis). El reclamo de la base decide quién procesa, así que reiniciar no pierde ni duplica el análisis. Sin tarea programada ni
// `setInterval`: el otro disparo es leer el reporte (ObtenerReporteUseCase).
//  · con la IA apagada (el valor por defecto) no hay nada que retomar y NO se consulta la base al arrancar;
//  · el barrido NO retrasa el arranque (se lanza y no se espera) y un fallo suyo nunca lo impide: solo se registra un código.
export class BarridoReportes implements OnApplicationBootstrap {
  private corrida: Promise<void> = Promise.resolve();

  constructor(
    private readonly procesador: Pick<ProcesadorReportes, 'reanudarPendientes'>,
    private readonly detector: DetectorDanos,
    private readonly logger: Pick<Logger, 'warn'> = new Logger(BarridoReportes.name),
  ) {}

  onApplicationBootstrap(): void {
    if (!this.detector.activo) return;
    this.corrida = this.procesador
      .reanudarPendientes()
      .then(() => undefined)
      .catch(() => this.logger.warn('REPORTE_BARRIDO_FALLIDO'));
  }

  // Espera a que termine el barrido lanzado (para pruebas y para apagar con orden).
  esperar(): Promise<void> {
    return this.corrida;
  }
}
