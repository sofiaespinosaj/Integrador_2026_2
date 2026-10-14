import { Injectable } from '@nestjs/common';
import { puedeCapturar } from '../domain/reglas-captura.js';
import { cargarServicioAutorizado, exigir, type Actor } from './acceso.js';
import { InspeccionesRepositorio } from './inspecciones.repositorio.js';
import { construirVista, type VistaInspeccion } from './vista-inspeccion.js';

// HU13 — Abre o RETOMA la inspección inicial del servicio. Idempotente: crea la cabecera si no existe y devuelve siempre el avance
// guardado (sin duplicar tomas). Solo el conductor asignado y solo con el servicio en `inspeccion_inicial`. Una inspección ya
// cerrada se devuelve tal cual aunque el servicio ya haya avanzado (es una lectura, no una captura).
@Injectable()
export class AbrirInspeccionUseCase {
  constructor(private readonly repositorio: InspeccionesRepositorio) {}

  async execute(actor: Actor, servicioId: string): Promise<VistaInspeccion> {
    const servicio = await cargarServicioAutorizado(this.repositorio, actor, servicioId, true);
    const existente = await this.repositorio.obtenerInspeccion(servicioId);

    if (existente?.estado !== 'cerrada') exigir(puedeCapturar(servicio.estado, existente?.estado ?? null));

    const inspeccion = existente ?? (await this.repositorio.abrirInspeccion(servicioId));
    const tomas = await this.repositorio.listarTomas(inspeccion.id);
    return construirVista(servicioId, inspeccion, tomas);
  }
}
