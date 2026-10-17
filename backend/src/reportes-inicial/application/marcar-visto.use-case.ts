import { Injectable } from '@nestjs/common';
import { cargarReporteVigente, cargarServicioAutorizado, type Actor } from './acceso.js';
import { ErrorReporte } from './errores-reporte.js';
import { ReportesRepositorio } from './reportes.repositorio.js';

// HU15 · T10 · RH15-78 — El conductor marca como VISTA la respuesta del cliente (el aviso de su panel desaparece). La hora la pone la base. Solo
// hay algo que ver cuando el cliente ya respondió. Idempotente: marcarlo otra vez no falla ni cambia la hora (la base solo deja marcar UNA
// vez un reporte definitivo, así que aquí se comprueba antes).
@Injectable()
export class MarcarVistoUseCase {
  constructor(private readonly repositorio: ReportesRepositorio) {}

  async execute(actor: Actor, servicioId: string): Promise<void> {
    await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'conductor');
    const reporte = await cargarReporteVigente(this.repositorio, servicioId);
    if (reporte.respondidoAt === null) throw new ErrorReporte('REPORTE_NO_ADMITE_CAMBIOS');
    if (reporte.vistoConductorAt !== null) return;
    await this.repositorio.marcarVisto(reporte.id);
  }
}
