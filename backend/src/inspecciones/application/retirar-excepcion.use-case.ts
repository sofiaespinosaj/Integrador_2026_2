import { Injectable } from '@nestjs/common';
import { puedeCapturar } from '../domain/reglas-captura.js';
import { CONTEXTO_INSPECCION } from '../domain/tipo-inspeccion.js';
import { cargarServicioAutorizado, exigir, type Actor } from './acceso.js';
import { ErrorInspeccion } from './errores-inspeccion.js';
import { InspeccionesRepositorio } from './inspecciones.repositorio.js';

// HU18 · RH18-43 — Retira una excepción (pasa a `retirada`; NUNCA se borra, D16) para poder fotografiar el ángulo o registrar otro motivo.
// Solo el conductor asignado. La excepción debe ser de la inspección FINAL del servicio de la URL (si no, el mismo 404). Idempotente.
// Con la final cerrada la base responde INSPECCION_CERRADA (salvo que ya estuviera retirada); con el servicio fuera de
// `en_camino_regreso` y la final en curso, ESTADO_SERVICIO_INVALIDO_FINAL.
@Injectable()
export class RetirarExcepcionUseCase {
  constructor(private readonly repositorio: InspeccionesRepositorio) {}

  async execute(actor: Actor, servicioId: string, excepcionId: string): Promise<{ retirada: true; repetida: boolean }> {
    const servicio = await cargarServicioAutorizado(this.repositorio, actor, servicioId, true);
    const inspeccion = await this.repositorio.obtenerInspeccion(servicioId, 'final');
    if (!inspeccion) throw new ErrorInspeccion('NO_ENCONTRADO');
    if (inspeccion.estado !== 'cerrada') {
      exigir(puedeCapturar(servicio.estado, inspeccion.estado, CONTEXTO_INSPECCION.final.estadoServicioCaptura), 'final');
    }
    const { repetida } = await this.repositorio.retirarExcepcion(inspeccion.id, excepcionId, actor.userId);
    return { retirada: true, repetida };
  }
}
