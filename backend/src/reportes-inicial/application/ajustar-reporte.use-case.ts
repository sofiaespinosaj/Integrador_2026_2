import { Injectable } from '@nestjs/common';
import { cargarReporteVigente, cargarServicioAutorizado, type Actor } from './acceso.js';
import { ReportesRepositorio, type ResultadoAjuste } from './reportes.repositorio.js';

// HU15 · T10 · RH15-33 — El conductor AJUSTA una discrepancia: la versión del cliente que no aceptó queda «reemplazado» (con su historial) y nace
// la versión siguiente como borrador manual, SIN llamar a la IA. Lo que el cliente marcó o agregó vuelve a «propuesto» para que el conductor
// decida. Una versión nueva solo nace desde `con_discrepancia`: un reporte aceptado es terminal.
// Idempotente: si ya existe el borrador que nació de un ajuste (el conductor repite la llamada), devuelve ese mismo.
@Injectable()
export class AjustarReporteUseCase {
  constructor(private readonly repositorio: ReportesRepositorio) {}

  async execute(actor: Actor, servicioId: string): Promise<ResultadoAjuste> {
    await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'conductor');
    const reporte = await cargarReporteVigente(this.repositorio, servicioId);
    if (reporte.version > 1 && reporte.estado === 'borrador_manual' && reporte.motivoManual === 'ajuste_discrepancia') {
      return { reporteId: reporte.id, repetida: true };
    }
    return this.repositorio.ajustarReporte(reporte.id, actor.userId);
  }
}
