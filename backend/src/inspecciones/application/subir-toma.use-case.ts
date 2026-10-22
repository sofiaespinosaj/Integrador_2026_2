import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { buscarAngulo } from '../domain/plantilla-angulos.js';
import { ADVERTENCIAS, FALLAS_DURAS } from '../domain/problemas.js';
import { puedeCapturar, puedeSubirToma } from '../domain/reglas-captura.js';
import { CONTEXTO_INSPECCION, type TipoInspeccion } from '../domain/tipo-inspeccion.js';
import { LIMITES_INSPECCION } from '../domain/umbrales-calidad.js';
import type { LimitadorSubidas } from '../infrastructure/limitador-subidas.js';
import { cargarServicioAutorizado, exigir, type Actor } from './acceso.js';
import { AlmacenFotos } from './almacen-fotos.js';
import { ErrorInspeccion, fallaDuraAError, traducirErrorBase } from './errores-inspeccion.js';
import { InspeccionesRepositorio } from './inspecciones.repositorio.js';
import { RevisorContenidoDesactivado, type RevisorContenidoImagen } from './revisor-contenido-imagen.js';
import { ValidadorCalidadImagen, type ResultadoValidacion } from './validador-calidad-imagen.js';
import { vistaToma, type VistaToma } from './vista-inspeccion.js';

// HU13 · T23 — Sube UNA toma de un ángulo. Orden (design §8):
//  1. acceso: solo el conductor asignado (ajeno o inexistente → el mismo 404; cliente y admin → 403);
//  2. entrada: ángulo de la plantilla, clave de la toma (UUID de la app) y archivo presentes (400);
//  3. el servicio debe estar en `inspeccion_inicial` y la inspección sin cerrar (409);
//  4. atajo idempotente: si ya hay una toma con esa clave, de ESTA inspección y ESTE ángulo, se devuelve sin analizar ni subir
//     (un reintento no gasta cupo); si la clave es de otro ángulo u otra inspección → 409;
//  5. tope de tomas por ángulo (409) y cupo de subidas por usuario (429), ANTES del análisis, que es lo caro;
//  6. análisis de calidad: una falla dura no guarda NADA (ni objeto ni fila ni la cabecera);
//     Si la revisión de contenido (visión) dice que NO es un vehículo, se agrega la advertencia NO_ES_VEHICULO (aceptable, no bloquea);
//     si esa revisión no se puede hacer, la foto sigue como si no existiera;
//  7. se sube a Storage la versión LIMPIA (sin EXIF/GPS y sin datos pegados) con una ruta opaca y se registra en la base.
//  8. COMPENSACIÓN (T24): si Storage funcionó y la base falló —o ya tenía esa toma por una carrera— se BORRA el objeto recién subido;
//     si ni el borrado se puede, se avisa con HUERFANO_PENDIENTE (solo el id de la inspección, nunca la ruta) para la limpieza de
//     huérfanos. La base manda: un objeto sin fila no es evidencia.

// UUID versiones 1 a 8 (la app genera uno v4 con expo-crypto).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface EntradaSubirToma {
  actor: Actor;
  servicioId: string;
  archivo: Buffer | undefined;
  angulo: string;
  claveToma: string;
  // HU18: tipo de inspección; si falta, la inicial (comportamiento de HU13 sin cambios).
  tipo?: TipoInspeccion;
}

export interface ResultadoSubirToma {
  foto: VistaToma;
  // true = toma nueva (201); false = el reintento de una subida ya guardada (200).
  nueva: boolean;
}

export class SubirTomaUseCase {
  constructor(
    private readonly repositorio: InspeccionesRepositorio,
    private readonly almacen: AlmacenFotos,
    private readonly validador: ValidadorCalidadImagen,
    private readonly limitador: LimitadorSubidas,
    // Identificador aleatorio del objeto en Storage (nunca la placa ni el ángulo).
    private readonly generarId: () => string = randomUUID,
    private readonly logger: Pick<Logger, 'warn'> = new Logger(SubirTomaUseCase.name),
    // Revisión de contenido; apagada por defecto.
    private readonly revisor: RevisorContenidoImagen = new RevisorContenidoDesactivado(),
  ) {}

  async execute(entrada: EntradaSubirToma): Promise<ResultadoSubirToma> {
    const { actor, servicioId, archivo, angulo, claveToma } = entrada;
    const tipo = entrada.tipo ?? 'inicial';
    const estadoRequerido = CONTEXTO_INSPECCION[tipo].estadoServicioCaptura;
    const servicio = await cargarServicioAutorizado(this.repositorio, actor, servicioId, true);

    const plantilla = buscarAngulo(angulo);
    if (!plantilla) throw new ErrorInspeccion('ANGULO_NO_VALIDO');
    if (!UUID.test(claveToma)) throw new ErrorInspeccion('CLAVE_TOMA_INVALIDA');
    if (!archivo || archivo.length === 0) throw new ErrorInspeccion('FALTA_ARCHIVO');

    let inspeccion = await this.repositorio.obtenerInspeccion(servicioId, tipo);
    exigir(puedeCapturar(servicio.estado, inspeccion?.estado ?? null, estadoRequerido), tipo);

    const existente = await this.repositorio.buscarTomaPorClave(claveToma);
    if (existente) {
      if (inspeccion && existente.inspeccionId === inspeccion.id && existente.angulo === angulo) {
        return { foto: vistaToma(existente, true), nueva: false };
      }
      throw new ErrorInspeccion('CLAVE_TOMA_NO_VALIDA');
    }

    const tomas = inspeccion ? await this.repositorio.listarTomas(inspeccion.id) : [];
    const usadas = tomas.filter((t) => t.angulo === angulo).length;
    exigir(puedeSubirToma(servicio.estado, inspeccion?.estado ?? null, usadas, undefined, estadoRequerido), tipo);

    const cupo = this.limitador.intentar(actor.userId);
    if (!cupo.permitido) throw new ErrorInspeccion('DEMASIADAS_SUBIDAS', { esperaSegundos: cupo.esperaSegundos });

    const validacion = await this.analizar(archivo, plantilla.orientacion);
    if (!validacion.guardable || !validacion.limpio) throw fallaDuraAError(validacion.fallaDura ?? FALLAS_DURAS.FOTO_ILEGIBLE);

    // HU18: solo la inspección inicial envía la foto al revisor de visión; la final no usa IA (CA-5).
    const noEsVehiculo = CONTEXTO_INSPECCION[tipo].revisaContenido && (await this.revisarContenido(validacion.limpio)) === false;
    const problemas = noEsVehiculo ? [ADVERTENCIAS.NO_ES_VEHICULO, ...validacion.problemas] : validacion.problemas;

    inspeccion ??= await this.repositorio.abrirInspeccion(servicioId, tipo);
    const ruta = `${inspeccion.id}/${this.generarId()}.jpg`;
    await this.almacen.subir(ruta, validacion.limpio);

    let registro: Awaited<ReturnType<InspeccionesRepositorio['registrarToma']>>;
    try {
      registro = await this.repositorio.registrarToma({
        inspeccionId: inspeccion.id,
        angulo,
        claveToma,
        ruta,
        metricas: validacion.metricas ? { ...validacion.metricas } : null,
        aceptable: validacion.aceptable && !noEsVehiculo,
        problemas: problemas.map((p) => ({ codigo: p.codigo, texto: p.texto })),
        maxIntentos: LIMITES_INSPECCION.maxIntentosPorAngulo,
      });
    } catch (error) {
      await this.limpiarObjeto(inspeccion.id, ruta);
      throw traducirErrorBase(error);
    }
    // Repetida = otra petición con la misma clave se adelantó: la base ya tiene SU objeto; el que acabamos de subir sobra.
    if (registro.repetida) await this.limpiarObjeto(inspeccion.id, ruta);
    return { foto: vistaToma(registro.toma, registro.repetida), nueva: !registro.repetida };
  }

  // Borra un objeto que quedó sin fila. Nunca lanza: si el borrado falla, avisa SIN la ruta ni el nombre del archivo.
  private async limpiarObjeto(inspeccionId: string, ruta: string): Promise<void> {
    try {
      await this.almacen.borrar(ruta);
    } catch {
      this.logger.warn(`HUERFANO_PENDIENTE inspeccion=${inspeccionId}`);
    }
  }

  // true = es un vehículo, false = no lo es, null = no se pudo revisar. Nunca lanza: la revisión es una ayuda, no un candado.
  private async revisarContenido(jpeg: Buffer): Promise<boolean | null> {
    try {
      const r = await this.revisor.revisar(jpeg);
      return r === null ? null : r.esVehiculo;
    } catch {
      return null;
    }
  }

  // Un fallo del propio validador (por ejemplo, el trabajador de calidad se cayó) es un 503 sin detalles; un archivo malo NO lanza:
  // vuelve como falla dura en el resultado.
  private async analizar(archivo: Buffer, orientacion: Parameters<ValidadorCalidadImagen['validar']>[1]): Promise<ResultadoValidacion> {
    try {
      return await this.validador.validar(archivo, orientacion);
    } catch {
      throw new ErrorInspeccion('NO_DISPONIBLE');
    }
  }
}
