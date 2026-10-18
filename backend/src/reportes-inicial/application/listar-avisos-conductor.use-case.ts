import { Injectable } from '@nestjs/common';
import type { Actor } from './acceso.js';
import { ErrorReporte } from './errores-reporte.js';
import { ReportesRepositorio } from './reportes.repositorio.js';

export interface AvisoDelConductor {
  servicioId: string;
  reporteId: string;
  version: number;
  estado: 'aceptado' | 'con_discrepancia';
  conCorrecciones: boolean;
  respondidoAt: string;
  escalado: boolean;
}

// HU15 · T11 · RH15-78 — Los avisos del CONDUCTOR: las respuestas del cliente (aceptó con o sin correcciones, o no estuvo de acuerdo) que todavía
// no marcó como vistas. Alimentan el banner de su panel; no hay push ni tabla genérica de notificaciones. Solo el conductor (cliente,
// administrador y roles desconocidos → 403).
@Injectable()
export class ListarAvisosConductorUseCase {
  constructor(private readonly repositorio: ReportesRepositorio) {}

  async execute(actor: Actor): Promise<AvisoDelConductor[]> {
    if (actor.rol !== 'conductor') throw new ErrorReporte('PROHIBIDO');
    const avisos = await this.repositorio.listarAvisosConductor(actor.userId);
    return avisos.map((a) => ({ ...a, respondidoAt: a.respondidoAt.toISOString() }));
  }
}
