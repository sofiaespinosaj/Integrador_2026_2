import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { ANGULOS_COMPARATIVO } from '../domain/angulos.js';
import { ComparativosRepositorio } from '../application/comparativos.repositorio.js';
import { DecisionIaPorServicio } from '../application/decision-ia-por-servicio.js';
import { ColaComparativos } from '../application/procesador-comparativos.service.js';

// HU19 · T35 · RH19-10, RH19-11, D11, P2 — Barrido que CREA los reportes comparativos de los servicios en `en_camino_regreso` con la inspección final cerrada y sin
// reporte, y retoma los que se quedaron «generando». Es, junto con el `POST` de la app, la única vía de creación: la lectura (GET) nunca crea. Así el reporte nace
// «al cerrar la final» sin editar un solo archivo de la inspección final (CA-5): el barrido pregunta a la base cada 30 s.
//  · Aplica la MISMA decisión de IA por servicio que el `POST` (DecisionIaPorServicio): el mismo servicio da el mismo resultado por cualquiera de los dos caminos.
//  · CORRE aunque la IA esté apagada: el borrador manual lo necesita. Un servicio sin trabajo no cuesta más que una consulta indexada.
//  · Un fallo al crear uno NO detiene los demás ni impide el arranque: solo se registra un código (nunca ids ni mensajes de la base).
//  · No se solapa: si una pasada sigue en curso, la siguiente se salta.
export interface ReanudadorDeAnalisis {
  reanudarPendientes(): Promise<number>;
}

export const PASO_DEL_BARRIDO_MS = 30_000;
const POR_PASADA = 20;

@Injectable()
export class BarridoComparativos implements OnApplicationBootstrap {
  private enCurso: Promise<void> | null = null;

  constructor(
    private readonly repositorio: ComparativosRepositorio,
    private readonly decision: DecisionIaPorServicio,
    private readonly cola: ColaComparativos,
    private readonly reanudador: ReanudadorDeAnalisis,
    private readonly logger: Pick<Logger, 'warn'> = new Logger(BarridoComparativos.name),
  ) {}

  // Al arrancar: se lanza y NO se espera (no retrasa el arranque, y un fallo suyo nunca lo impide).
  onApplicationBootstrap(): void {
    void this.pasada();
  }

  @Interval('comparativos-creacion', PASO_DEL_BARRIDO_MS)
  tictac(): void {
    void this.pasada();
  }

  // Una pasada completa. Devuelve la promesa para poder esperarla en las pruebas. Si ya hay una en curso, devuelve esa.
  pasada(): Promise<void> {
    if (this.enCurso) return this.enCurso;
    this.enCurso = this.ejecutar()
      .catch(() => this.logger.warn('COMPARATIVO_BARRIDO_FALLIDO'))
      .finally(() => {
        this.enCurso = null;
      });
    return this.enCurso;
  }

  private async ejecutar(): Promise<void> {
    const pendientes = await this.repositorio.pendientesDeCreacion(POR_PASADA);
    for (const { servicioId, clienteId } of pendientes) {
      try {
        const ia = this.decision.decidir({ clienteId });
        const r = await this.repositorio.crearReporte(servicioId, ANGULOS_COMPARATIVO, ia);
        if (r.reporteId !== null && r.creado && ia) this.cola.encolar(r.reporteId);
      } catch {
        this.logger.warn('COMPARATIVO_BARRIDO_CREACION_FALLIDA');
      }
    }
    await this.reanudador.reanudarPendientes();
  }
}
