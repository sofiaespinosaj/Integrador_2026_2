import { Injectable } from '@nestjs/common';
import { OBLIGATORIOS_FINAL, OPCIONALES_FINAL } from '../domain/angulos-exigidos.js';
import { esMotivoExcepcion, LIMITES_EXCEPCIONES } from '../domain/excepciones.js';
import { buscarAngulo } from '../domain/plantilla-angulos.js';
import { puedeCapturar } from '../domain/reglas-captura.js';
import { CONTEXTO_INSPECCION } from '../domain/tipo-inspeccion.js';
import { cargarServicioAutorizado, exigir, type Actor } from './acceso.js';
import { ErrorInspeccion } from './errores-inspeccion.js';
import { InspeccionesRepositorio } from './inspecciones.repositorio.js';

// HU18 · RH18-40 a RH18-42, RH18-47, RH18-48 — Registra una excepción: un ángulo EXIGIDO que no se pudo fotografiar, con un motivo de
// LISTA CERRADA (sin texto libre). Orden: acceso (solo el conductor asignado) → ángulo de la plantilla (400) → motivo de la lista (400)
// → servicio en `en_camino_regreso` y final sin cerrar (409) → respuesta TEMPRANA del tope → la base (hu18_registrar_excepcion), que
// vuelve a comprobar todo con la inspección bloqueada y es la última palabra (ángulo exigido, toma confirmada, tope, carreras).
// Idempotente por (ángulo, motivo). Quién la registra sale del TOKEN y la hora la pone la base. La respuesta no incluye al actor.
export interface DatosExcepcion {
  angulo?: unknown;
  motivo?: unknown;
}

export interface ResultadoExcepcion {
  excepcion: { id: string; angulo: string; motivo: string; estado: 'activa' | 'retirada' };
  nueva: boolean;
}

@Injectable()
export class RegistrarExcepcionUseCase {
  constructor(private readonly repositorio: InspeccionesRepositorio) {}

  async execute(actor: Actor, servicioId: string, datos: DatosExcepcion): Promise<ResultadoExcepcion> {
    const servicio = await cargarServicioAutorizado(this.repositorio, actor, servicioId, true);

    const angulo = typeof datos.angulo === 'string' ? buscarAngulo(datos.angulo)?.id : undefined;
    if (!angulo) throw new ErrorInspeccion('ANGULO_NO_VALIDO');
    if (!esMotivoExcepcion(datos.motivo)) throw new ErrorInspeccion('MOTIVO_NO_VALIDO');
    const motivo = datos.motivo;

    const inspeccion = await this.repositorio.obtenerInspeccion(servicioId, 'final');
    exigir(puedeCapturar(servicio.estado, inspeccion?.estado ?? null, CONTEXTO_INSPECCION.final.estadoServicioCaptura), 'final');
    if (!inspeccion) throw new ErrorInspeccion('NO_ENCONTRADO');

    // Respuesta temprana del tope con el conteo EFECTIVO (activas de ángulos sin toma confirmada). Repetir una excepción ya registrada no lo consume.
    const [excepciones, tomas] = await Promise.all([this.repositorio.listarExcepciones(inspeccion.id), this.repositorio.listarTomas(inspeccion.id)]);
    const confirmados = new Set(tomas.filter((t) => t.estado === 'confirmada').map((t) => t.angulo));
    const efectivas = excepciones.filter((e) => e.estado === 'activa' && !confirmados.has(e.angulo));
    const yaTiene = excepciones.some((e) => e.estado === 'activa' && e.angulo === angulo);
    if (!yaTiene && efectivas.length >= LIMITES_EXCEPCIONES.maxActivas) {
      throw new ErrorInspeccion('TOPE_EXCEPCIONES', { max: LIMITES_EXCEPCIONES.maxActivas });
    }

    const { repetida, excepcion } = await this.repositorio.registrarExcepcion({
      inspeccionId: inspeccion.id,
      angulo,
      motivo,
      actorUserId: actor.userId,
      obligatorios: OBLIGATORIOS_FINAL,
      opcionales: OPCIONALES_FINAL,
      maxActivas: LIMITES_EXCEPCIONES.maxActivas,
    });
    return { excepcion: { id: excepcion.id, angulo: excepcion.angulo, motivo: excepcion.motivo, estado: excepcion.estado }, nueva: !repetida };
  }
}
