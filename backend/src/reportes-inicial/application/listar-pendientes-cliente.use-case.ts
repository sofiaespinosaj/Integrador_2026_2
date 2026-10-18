import { LIMITES_REPORTE, plazoSinRespuestaVencido, type LimitesReporte } from '../domain/limites.js';
import type { Actor } from './acceso.js';
import { ErrorReporte } from './errores-reporte.js';
import { ReportesRepositorio } from './reportes.repositorio.js';

export interface PendienteDelCliente {
  servicioId: string;
  reporteId: string;
  version: number;
  enviadoAt: string;
  sinRespuesta: boolean;
}

// HU15 · T11 · RH15-36, RH15-37 — Los reportes que el CLIENTE todavía no respondió (de sus servicios): de ahí salen el banner y el recordatorio de
// cada 10 minutos con la app abierta. No hay tabla de notificaciones ni push: la app pregunta. «Sin respuesta» se calcula al leer, con la hora
// del servidor. Solo el cliente (conductor, administrador y roles desconocidos → 403). Sin @Injectable: lleva el reloj y los límites.
export class ListarPendientesClienteUseCase {
  constructor(
    private readonly repositorio: ReportesRepositorio,
    private readonly limites: LimitesReporte = LIMITES_REPORTE,
    private readonly ahora: () => Date = () => new Date(),
  ) {}

  async execute(actor: Actor): Promise<PendienteDelCliente[]> {
    if (actor.rol !== 'cliente') throw new ErrorReporte('PROHIBIDO');
    const ahora = this.ahora();
    const pendientes = await this.repositorio.listarPendientesCliente(actor.userId);
    return pendientes.map((p) => ({
      servicioId: p.servicioId,
      reporteId: p.reporteId,
      version: p.version,
      enviadoAt: p.enviadoAt.toISOString(),
      sinRespuesta: plazoSinRespuestaVencido(p.enviadoAt, ahora, this.limites.horasSinRespuesta),
    }));
  }
}
