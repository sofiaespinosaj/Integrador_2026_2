import { Injectable } from '@nestjs/common';
import { puedeCapturar } from '../domain/reglas-captura.js';
import { CONTEXTO_INSPECCION } from '../domain/tipo-inspeccion.js';
import { cargarServicioAutorizado, exigir, type Actor } from './acceso.js';
import { cargarVistaFinal } from './cargar-vista-final.js';
import { InspeccionesRepositorio } from './inspecciones.repositorio.js';
import type { VistaInspeccionFinal } from './vista-inspeccion-final.js';

// HU18 · RH18-01, RH18-02, RH18-03 — Abre o RETOMA (idempotente) la inspección FINAL del servicio y devuelve el avance. Solo el conductor
// asignado y solo con el servicio en `en_camino_regreso` (no hay estado nuevo, D3). Una final ya cerrada se devuelve tal cual aunque el
// servicio haya avanzado (es una lectura, no una captura). Es el espejo de AbrirInspeccionUseCase de HU13, que no se toca.
@Injectable()
export class AbrirInspeccionFinalUseCase {
  constructor(private readonly repositorio: InspeccionesRepositorio) {}

  async execute(actor: Actor, servicioId: string): Promise<VistaInspeccionFinal> {
    const servicio = await cargarServicioAutorizado(this.repositorio, actor, servicioId, true);
    const existente = await this.repositorio.obtenerInspeccion(servicioId, 'final');

    if (existente?.estado !== 'cerrada') {
      exigir(puedeCapturar(servicio.estado, existente?.estado ?? null, CONTEXTO_INSPECCION.final.estadoServicioCaptura), 'final');
    }
    const inspeccion = existente ?? (await this.repositorio.abrirInspeccion(servicioId, 'final'));
    return cargarVistaFinal(this.repositorio, servicioId, inspeccion);
  }
}
