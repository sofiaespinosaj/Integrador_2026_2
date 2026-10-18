import { Injectable } from '@nestjs/common';
import { LIMITE_COMENTARIO, sanearTexto } from '../domain/saneador-texto.js';
import { cargarReporteVigente, cargarServicioAutorizado, exigirBorrador, type Actor } from './acceso.js';
import { ErrorReporte } from './errores-reporte.js';
import { ReportesRepositorio, type CambiosAuditoria, type EstadoHallazgo } from './reportes.repositorio.js';

export interface EntradaAuditoria {
  estado?: unknown;
  comentario?: unknown;
}

// HU15 · T10 · RH15-22 — Auditoría del conductor: confirma o descarta un hallazgo y/o lo comenta, mientras el reporte es un borrador. Un hallazgo
// revisado no vuelve a «propuesto». El hallazgo debe ser del reporte vigente DE ESTE servicio (si no, el mismo 404 que uno inexistente).
// La respuesta es un acuse mínimo: la app vuelve a pedir el reporte, y así nada del hallazgo (ni su confianza) sale por aquí.
@Injectable()
export class AuditarHallazgoUseCase {
  constructor(private readonly repositorio: ReportesRepositorio) {}

  async execute(actor: Actor, servicioId: string, hallazgoId: string, entrada: EntradaAuditoria): Promise<{ hallazgoId: string; estado: EstadoHallazgo }> {
    await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'conductor');
    const reporte = await cargarReporteVigente(this.repositorio, servicioId);
    const hallazgo = await this.repositorio.obtenerHallazgo(hallazgoId);
    if (!hallazgo || hallazgo.reporteId !== reporte.id) throw new ErrorReporte('REPORTE_NO_ENCONTRADO');
    exigirBorrador(reporte);

    const cambios = leerCambios(entrada);
    const actualizado = await this.repositorio.auditarHallazgo(hallazgoId, cambios);
    return { hallazgoId: actualizado.id, estado: actualizado.estado };
  }
}

function leerCambios(entrada: EntradaAuditoria): CambiosAuditoria {
  const { estado, comentario } = entrada ?? {};
  const cambios: CambiosAuditoria = {};
  if (estado !== undefined) {
    if (estado !== 'confirmado' && estado !== 'descartado') throw new ErrorReporte('DATOS_INVALIDOS');
    cambios.estado = estado;
  }
  if (comentario !== undefined) {
    if (comentario !== null && typeof comentario !== 'string') throw new ErrorReporte('DATOS_INVALIDOS');
    const limpio = sanearTexto(comentario, LIMITE_COMENTARIO);
    cambios.comentario = limpio === '' ? null : limpio;
  }
  // Sin nada que cambiar no hay operación.
  if (cambios.estado === undefined && cambios.comentario === undefined) throw new ErrorReporte('DATOS_INVALIDOS');
  return cambios;
}
