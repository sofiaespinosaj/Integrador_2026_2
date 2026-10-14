import { isAxiosError } from 'axios';
import { api } from '@/core/api/client';
import { MENSAJE_GENERICO, mensajeParaCodigo } from '../domain/errores';
import type { TomaVista, UrlFirmada, VistaInspeccion } from '../domain/tipos';

// HU13 · T41 — Cliente HTTP de la inspección. Todo error sale como ErrorInspeccionApp: mensaje en español, status, code, espera
// (429) y faltantes (409), sin dejar pasar el error crudo de la librería ni el texto del servidor para un code conocido.

export class ErrorInspeccionApp extends Error {
  constructor(
    mensaje: string,
    readonly code: string,
    readonly status: number | undefined,
    readonly hayRespuesta: boolean,
    readonly esperaSegundos?: number,
    readonly faltan?: string[],
  ) {
    super(mensaje);
    this.name = 'ErrorInspeccionApp';
  }
}

function traducir(error: unknown): ErrorInspeccionApp {
  if (error instanceof ErrorInspeccionApp) return error;
  if (!isAxiosError(error)) return new ErrorInspeccionApp(MENSAJE_GENERICO, 'NO_DISPONIBLE', undefined, false);

  const respuesta = error.response;
  if (!respuesta) {
    const agotado = error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT';
    const code = agotado ? 'TIEMPO_AGOTADO' : 'SIN_CONEXION';
    return new ErrorInspeccionApp(mensajeParaCodigo(code), code, undefined, false);
  }

  const cuerpo = (typeof respuesta.data === 'object' && respuesta.data !== null ? respuesta.data : {}) as {
    code?: unknown;
    message?: unknown;
    esperaSegundos?: unknown;
    faltan?: unknown;
  };
  const conocido = typeof cuerpo.code === 'string' && mensajeParaCodigo(cuerpo.code) !== MENSAJE_GENERICO;
  const code = typeof cuerpo.code === 'string' && cuerpo.code.length > 0 ? cuerpo.code : 'SIN_CODIGO';
  // Un code conocido siempre usa el texto del catálogo (en español). Sin code, se usa el mensaje del backend si es texto corto.
  const mensaje = conocido
    ? mensajeParaCodigo(code)
    : typeof cuerpo.message === 'string' && cuerpo.message.trim().length > 0 && cuerpo.message.length <= 160
      ? cuerpo.message
      : MENSAJE_GENERICO;
  return new ErrorInspeccionApp(
    mensaje,
    code,
    respuesta.status,
    true,
    typeof cuerpo.esperaSegundos === 'number' ? cuerpo.esperaSegundos : respuestaRetryAfter(respuesta.headers),
    Array.isArray(cuerpo.faltan) ? cuerpo.faltan.filter((f): f is string => typeof f === 'string') : undefined,
  );
}

function respuestaRetryAfter(cabeceras: unknown): number | undefined {
  const valor = (cabeceras as Record<string, unknown> | undefined)?.['retry-after'];
  const n = typeof valor === 'string' || typeof valor === 'number' ? Number(valor) : Number.NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

async function conTraduccion<T>(accion: () => Promise<T>): Promise<T> {
  try {
    return await accion();
  } catch (error) {
    throw traducir(error);
  }
}

export interface EntradaSubida {
  // Ruta local de la foto ya comprimida (la prepara prepararFoto).
  uri: string;
  angulo: string;
  // UUID de esta toma: se reutiliza en cada reintento para que el backend no duplique.
  claveToma: string;
}

const base = (servicioId: string) => `/servicios/${servicioId}/inspeccion`;

export const inspeccionApi = {
  obtener: (servicioId: string) =>
    conTraduccion(async () => (await api.get<VistaInspeccion>(base(servicioId))).data),

  abrir: (servicioId: string) =>
    conTraduccion(async () => (await api.post<VistaInspeccion>(base(servicioId), {})).data),

  // HU09: en_camino_recogida → inspeccion_inicial. No cambia la matriz.
  iniciar: (servicioId: string) =>
    conTraduccion(async () =>
      (await api.post<unknown>(`/servicios/${servicioId}/transicion`, { estadoEsperado: 'en_camino_recogida', estadoDestino: 'inspeccion_inicial' })).data,
    ),

  subir: (servicioId: string, entrada: EntradaSubida) =>
    conTraduccion(async () => {
      const formulario = new FormData();
      formulario.append('angulo', entrada.angulo);
      formulario.append('claveToma', entrada.claveToma);
      formulario.append('file', { uri: entrada.uri, name: 'foto.jpg', type: 'image/jpeg' } as unknown as Blob);
      const res = await api.post<{ foto: TomaVista }>(`${base(servicioId)}/fotos`, formulario, {
        headers: { 'Content-Type': 'multipart/form-data' },
        transformRequest: (d) => d,
        timeout: 60_000,
      });
      // 201 = toma nueva; 200 = el reintento de una subida que ya estaba guardada.
      return { foto: res.data.foto, nueva: res.status === 201 };
    }),

  confirmar: (servicioId: string, fotoId: string, aceptoAdvertencias: boolean) =>
    conTraduccion(async () =>
      (await api.post<{ foto: TomaVista }>(`${base(servicioId)}/fotos/${fotoId}/confirmar`, { aceptoAdvertencias })).data,
    ),

  descartar: (servicioId: string, fotoId: string) =>
    conTraduccion(async () => (await api.post<{ foto: TomaVista }>(`${base(servicioId)}/fotos/${fotoId}/descartar`, {})).data),

  cerrar: (servicioId: string) =>
    conTraduccion(async () => (await api.post<{ cerrada: true; repetida: boolean }>(`${base(servicioId)}/cerrar`, {})).data),

  url: (servicioId: string, fotoId: string) =>
    conTraduccion(async () => (await api.get<UrlFirmada>(`${base(servicioId)}/fotos/${fotoId}/url`)).data),
};
