import { Injectable } from '@nestjs/common';
import { ANGULOS_OBLIGATORIOS, VERSION_PLANTILLA } from '../domain/plantilla-angulos.js';
import { evaluarCierre, puedeCapturar } from '../domain/reglas-captura.js';
import { cargarServicioAutorizado, exigir, type Actor } from './acceso.js';
import { ErrorInspeccion } from './errores-inspeccion.js';
import { InspeccionesRepositorio } from './inspecciones.repositorio.js';

// HU13 · T26 — Cierra la inspección (RF-25, RF-26): solo con los ángulos obligatorios CONFIRMADOS (una toma sin confirmar no cuenta).
//  · idempotente: cerrar lo ya cerrado responde 200 (aunque el servicio ya haya avanzado de estado);
//  · quién cierra sale del TOKEN, y la hora y la versión de la plantilla las fija la base en hu13_cerrar_inspeccion;
//  · la respuesta temprana lista lo que falta; la función de la base lo vuelve a comprobar con la inspección bloqueada (carrera);
//  · una inspección cerrada no se reabre desde aquí: eso es del administrador y no es parte de esta HU.
// Cerrar la captura NO equivale a que el cliente acepte el reporte (HU15), ni habilita pasar a `en_camino_lavadero`: ese candado
// es de la HU15 (limitación conocida RF-54).
@Injectable()
export class CerrarInspeccionUseCase {
  constructor(private readonly repositorio: InspeccionesRepositorio) {}

  async execute(actor: Actor, servicioId: string): Promise<{ cerrada: true; repetida: boolean }> {
    const servicio = await cargarServicioAutorizado(this.repositorio, actor, servicioId, true);
    const inspeccion = await this.repositorio.obtenerInspeccion(servicioId);

    if (inspeccion?.estado === 'cerrada') return { cerrada: true, repetida: true };
    exigir(puedeCapturar(servicio.estado, inspeccion?.estado ?? null));
    if (!inspeccion) throw new ErrorInspeccion('FALTAN_OBLIGATORIOS', { faltan: [...ANGULOS_OBLIGATORIOS] });

    const tomas = await this.repositorio.listarTomas(inspeccion.id);
    const confirmados = tomas.filter((t) => t.estado === 'confirmada').map((t) => t.angulo);
    const previa = evaluarCierre(ANGULOS_OBLIGATORIOS, confirmados);
    if (!previa.puedeCerrar) throw new ErrorInspeccion('FALTAN_OBLIGATORIOS', { faltan: previa.faltan });

    const resultado = await this.repositorio.cerrarInspeccion(inspeccion.id, actor.userId, ANGULOS_OBLIGATORIOS, VERSION_PLANTILLA);
    if (!resultado.cerrada) throw new ErrorInspeccion('FALTAN_OBLIGATORIOS', { faltan: resultado.faltan });
    return { cerrada: true, repetida: resultado.repetida };
  }
}
