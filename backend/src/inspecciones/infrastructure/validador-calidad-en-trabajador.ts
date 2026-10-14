import { fileURLToPath } from 'node:url';
import { Worker, type ResourceLimits } from 'node:worker_threads';
import type { OnModuleDestroy } from '@nestjs/common';
import { ValidadorCalidadImagen, type ResultadoValidacion } from '../application/validador-calidad-imagen.js';
import type { Orientacion } from '../domain/plantilla-angulos.js';
import { LIMITES_TRABAJADOR } from '../domain/umbrales-calidad.js';

// HU13 · T20 — Validador de calidad que ejecuta el análisis en `worker_threads` (regla del diseño §6.6: el p95 medido en T19 fue de
// 122 a 273 ms, muy por encima de 100 ms). Decodificar con jpeg-js es síncrono: en el hilo principal frenaría todas las demás
// peticiones. El POOL (2 trabajadores por defecto) acota a la vez la CPU en paralelo y la memoria (cada análisis llega a ~100-300 MB).
//
//  · cola FIFO: si los dos trabajadores están ocupados, el trabajo espera (no se pierde ni se rechaza);
//  · al trabajador se le manda una COPIA del JPEG (el búfer del llamador no se desprende);
//  · si un trabajador falla, se cae o tarda más del tiempo máximo, ese trabajo se rechaza con ErrorTrabajadorCalidad (el caso de uso
//    lo traduce en un 503 sin detalles), el trabajador se retira y el siguiente trabajo arranca en uno nuevo;
//  · un archivo malo NO es un error del trabajador: vuelve como falla dura en el resultado.

export class ErrorTrabajadorCalidad extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorTrabajadorCalidad';
  }
}

// Lo mínimo que se usa de un Worker (así las pruebas inyectan uno falso).
export interface TrabajadorLike {
  postMessage(valor: unknown, transferibles?: ArrayBuffer[]): void;
  on(evento: 'message' | 'error' | 'exit', escucha: (...argumentos: any[]) => void): unknown; // eslint-disable-line @typescript-eslint/no-explicit-any
  terminate(): unknown;
  unref?(): unknown;
}

export interface OpcionesPool {
  // Trabajadores en paralelo (CPU y memoria). Por defecto 2.
  tamano?: number;
  // Tiempo máximo de un análisis antes de terminar al trabajador. Por defecto 20 s (T19: el peor caso ronda 0,3 s).
  tiempoMaximoMs?: number;
  // Memoria máxima de cada trabajador (resourceLimits). Por defecto LIMITES_TRABAJADOR: si un análisis la excede, muere ESE trabajador.
  limitesRecursos?: ResourceLimits;
  // Ruta del archivo del trabajador (JavaScript). Por defecto el compilado junto a este archivo.
  rutaTrabajador?: string;
  // Solo para pruebas.
  crearTrabajador?: () => TrabajadorLike;
}

type RespuestaTrabajo = { id: number; resultado: ResultadoValidacion & { limpio: Uint8Array | null } } | { id: number; error: string };

interface Trabajo {
  id: number;
  jpeg: Buffer;
  orientacion: Orientacion;
  resolver: (resultado: ResultadoValidacion) => void;
  rechazar: (error: Error) => void;
}

interface Ranura {
  trabajador: TrabajadorLike;
  ocupado: Trabajo | null;
  temporizador: NodeJS.Timeout | null;
}

const TAMANO_POR_DEFECTO = 2;
const TIEMPO_MAXIMO_POR_DEFECTO_MS = 20_000;

export class ValidadorCalidadEnTrabajador extends ValidadorCalidadImagen implements OnModuleDestroy {
  private readonly tamano: number;
  private readonly tiempoMaximoMs: number;
  private readonly crearTrabajador: () => TrabajadorLike;
  private readonly cola: Trabajo[] = [];
  private readonly ranuras: Ranura[] = [];
  private siguienteId = 1;
  private cerrado = false;

  constructor(opciones: OpcionesPool = {}) {
    super();
    this.tamano = opciones.tamano ?? TAMANO_POR_DEFECTO;
    this.tiempoMaximoMs = opciones.tiempoMaximoMs ?? TIEMPO_MAXIMO_POR_DEFECTO_MS;
    if (!Number.isInteger(this.tamano) || this.tamano < 1) throw new Error('El tamaño del pool no es válido');
    if (!Number.isFinite(this.tiempoMaximoMs) || this.tiempoMaximoMs <= 0) throw new Error('El tiempo máximo no es válido');
    const ruta = opciones.rutaTrabajador ?? fileURLToPath(new URL('./trabajador-calidad.worker.js', import.meta.url));
    const limites: ResourceLimits = { ...(opciones.limitesRecursos ?? LIMITES_TRABAJADOR) };
    this.crearTrabajador = opciones.crearTrabajador ?? (() => new Worker(ruta, { resourceLimits: limites }) as unknown as TrabajadorLike);
  }

  validar(jpeg: Buffer, orientacion: Orientacion): Promise<ResultadoValidacion> {
    if (this.cerrado) return Promise.reject(new ErrorTrabajadorCalidad('El validador de calidad está apagado'));
    return new Promise<ResultadoValidacion>((resolver, rechazar) => {
      this.cola.push({ id: this.siguienteId++, jpeg, orientacion, resolver, rechazar });
      this.avanzar();
    });
  }

  async onModuleDestroy(): Promise<void> {
    this.cerrado = true;
    for (const ranura of this.ranuras.slice()) this.retirar(ranura, new ErrorTrabajadorCalidad('El validador de calidad se apagó'));
    for (const trabajo of this.cola.splice(0)) trabajo.rechazar(new ErrorTrabajadorCalidad('El validador de calidad se apagó'));
  }

  // Reparte la cola entre los trabajadores libres, creando alguno nuevo mientras no se llegue al tamaño del pool.
  private avanzar(): void {
    while (this.cola.length > 0 && !this.cerrado) {
      let ranura = this.ranuras.find((r) => r.ocupado === null);
      if (!ranura && this.ranuras.length < this.tamano) {
        try {
          ranura = this.nuevaRanura();
        } catch {
          // No se pudo abrir el trabajador (sin memoria, archivo ausente…): el trabajo no se queda colgado.
          this.cola.shift()?.rechazar(new ErrorTrabajadorCalidad('No se pudo abrir el trabajador de calidad'));
          continue;
        }
      }
      if (!ranura) break; // todos ocupados: el resto espera
      this.asignar(ranura, this.cola.shift() as Trabajo);
    }
  }

  private nuevaRanura(): Ranura {
    const trabajador = this.crearTrabajador();
    trabajador.unref?.(); // un trabajador ocioso no debe impedir que el proceso termine
    const ranura: Ranura = { trabajador, ocupado: null, temporizador: null };
    trabajador.on('message', (respuesta: RespuestaTrabajo) => this.alResponder(ranura, respuesta));
    trabajador.on('error', () => this.retirar(ranura, new ErrorTrabajadorCalidad('El trabajador de calidad falló')));
    trabajador.on('exit', () => {
      if (this.ranuras.includes(ranura)) this.retirar(ranura, new ErrorTrabajadorCalidad('El trabajador de calidad terminó de forma inesperada'));
    });
    this.ranuras.push(ranura);
    return ranura;
  }

  private asignar(ranura: Ranura, trabajo: Trabajo): void {
    ranura.ocupado = trabajo;
    ranura.temporizador = setTimeout(
      () => this.retirar(ranura, new ErrorTrabajadorCalidad('El análisis de la foto tardó demasiado')),
      this.tiempoMaximoMs,
    );
    ranura.temporizador.unref?.();
    // Una COPIA: transferir el búfer del llamador lo desprendería (y los Buffer pequeños comparten un *pool* de memoria).
    const copia = new Uint8Array(trabajo.jpeg);
    ranura.trabajador.postMessage({ id: trabajo.id, jpeg: copia, orientacion: trabajo.orientacion }, [copia.buffer]);
  }

  private alResponder(ranura: Ranura, respuesta: RespuestaTrabajo): void {
    const trabajo = ranura.ocupado;
    if (!trabajo || trabajo.id !== respuesta.id) return; // respuesta tardía de un trabajo ya cancelado
    if (ranura.temporizador) clearTimeout(ranura.temporizador);
    ranura.temporizador = null;
    ranura.ocupado = null;
    if ('error' in respuesta) trabajo.rechazar(new ErrorTrabajadorCalidad('El trabajador no pudo analizar la foto'));
    else trabajo.resolver({ ...respuesta.resultado, limpio: respuesta.resultado.limpio ? Buffer.from(respuesta.resultado.limpio) : null });
    this.avanzar();
  }

  // Saca al trabajador del pool y lo termina; el trabajo que tenía en curso se rechaza. Es idempotente.
  private retirar(ranura: Ranura, error: ErrorTrabajadorCalidad): void {
    const posicion = this.ranuras.indexOf(ranura);
    if (posicion < 0) return;
    this.ranuras.splice(posicion, 1);
    if (ranura.temporizador) clearTimeout(ranura.temporizador);
    ranura.temporizador = null;
    try {
      void Promise.resolve(ranura.trabajador.terminate()).catch(() => undefined);
    } catch {
      // ya estaba terminado
    }
    const trabajo = ranura.ocupado;
    ranura.ocupado = null;
    trabajo?.rechazar(error);
    this.avanzar();
  }
}
