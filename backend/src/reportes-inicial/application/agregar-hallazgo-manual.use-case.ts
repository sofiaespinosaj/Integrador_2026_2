import { Injectable } from '@nestjs/common';
import { LIMITE_COMENTARIO, sanearTexto } from '../domain/saneador-texto.js';
import { esTipoDano } from '../domain/tipos-dano.js';
import { leerZonaObjeto } from '../domain/zona.js';
import { cargarReporteVigente, cargarServicioAutorizado, exigirBorrador, type Actor } from './acceso.js';
import { ErrorReporte } from './errores-reporte.js';
import { ReportesRepositorio } from './reportes.repositorio.js';

export interface EntradaHallazgoManualDelConductor {
  fotoId?: unknown;
  tipo?: unknown;
  zona?: unknown;
  comentario?: unknown;
}

// HU15 · T10 · RH15-20, RH15-23 — El conductor agrega un hallazgo A MANO sobre una foto del reporte (también cuando la IA estaba apagada o falló:
// es el modo manual). Lleva el `foto_id` (la toma exacta), el tipo del enum cerrado, una zona aproximada opcional y un comentario opcional
// (≤ 280, saneado). Solo mientras el reporte es un borrador. El autor sale del TOKEN, nunca del cuerpo.
@Injectable()
export class AgregarHallazgoManualUseCase {
  constructor(private readonly repositorio: ReportesRepositorio) {}

  async execute(actor: Actor, servicioId: string, entrada: EntradaHallazgoManualDelConductor): Promise<{ hallazgoId: string }> {
    await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'conductor');
    const reporte = await cargarReporteVigente(this.repositorio, servicioId);
    exigirBorrador(reporte);

    const { fotoId, tipo, zona, comentario } = entrada ?? {};
    if (typeof fotoId !== 'string' || fotoId === '' || fotoId.length > 64) throw new ErrorReporte('DATOS_INVALIDOS');
    if (!esTipoDano(tipo)) throw new ErrorReporte('DATOS_INVALIDOS');
    const zonaLeida = leerZonaObjeto(zona);
    if (zonaLeida === 'invalida') throw new ErrorReporte('DATOS_INVALIDOS');
    if (comentario !== undefined && comentario !== null && typeof comentario !== 'string') throw new ErrorReporte('DATOS_INVALIDOS');
    const limpio = sanearTexto(comentario, LIMITE_COMENTARIO);

    const hallazgo = await this.repositorio.agregarHallazgoManual(reporte.id, {
      fotoId,
      tipo,
      zona: zonaLeida,
      comentario: limpio === '' ? null : limpio,
      autorId: actor.userId,
    });
    return { hallazgoId: hallazgo.id };
  }
}
