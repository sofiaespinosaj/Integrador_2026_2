import { Injectable } from '@nestjs/common';
import { cargarReporteVigente, cargarServicioAutorizado, type Actor } from './acceso.js';
import { ErrorReporte } from './errores-reporte.js';
import { ReportesRepositorio, type ResultadoEnvio } from './reportes.repositorio.js';

// HU15 · T10 · RH15-24, RH15-25, RH15-26 — El conductor ENVÍA el reporte al cliente. Ningún hallazgo puede quedar «propuesto»: la IA propone y el
// conductor decide (409 con cuántos faltan). No se envía un reporte que se está generando. La hora y quién lo revisó los pone la base.
// Repetirlo es idempotente.
@Injectable()
export class EnviarReporteUseCase {
  constructor(private readonly repositorio: ReportesRepositorio) {}

  async execute(actor: Actor, servicioId: string): Promise<ResultadoEnvio> {
    await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'conductor');
    const reporte = await cargarReporteVigente(this.repositorio, servicioId);
    if (reporte.estado === 'generando') throw new ErrorReporte('REPORTE_GENERANDO');
    return this.repositorio.enviarReporte(reporte.id, actor.userId);
  }
}
