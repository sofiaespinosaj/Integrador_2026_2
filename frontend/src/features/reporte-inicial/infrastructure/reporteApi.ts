import { isAxiosError } from 'axios';
import { api } from '@/core/api/client';
import { ErrorReporteApp, MENSAJE_GENERICO, mensajeParaCodigo } from '../domain/errores';
import { leerNotificaciones, type NotificacionReporte } from '../domain/notificaciones';
import { RespuestaNoValida, normalizarAvisos, normalizarPendientes, normalizarRespuesta } from '../domain/normalizar';
import {
  ESTADOS_REPORTE,
  type AvisoDelConductor,
  type CambiosAuditoria,
  type EntradaHallazgo,
  type EntradaRespuesta,
  type EstadoHallazgo,
  type EstadoReporte,
  type PendienteDelCliente,
  type RespuestaReporte,
  type ResultadoAjuste,
  type ResultadoEnvio,
  type ResultadoRespuesta,
  type UrlFirmada,
  type VistaReporte,
} from '../domain/tipos';

export { ErrorReporteApp };
export type { CambiosAuditoria, EntradaHallazgo, EntradaMarca, EntradaRespuesta } from '../domain/tipos';

// HU15 · T33 — Cliente HTTP del reporte de estado inicial. Todo error sale como ErrorReporteApp: mensaje en español, status, code, espera (429) y
// pendientes (409), sin dejar pasar el error crudo de la librería ni el texto del servidor para un code conocido. Toda respuesta se comprueba
// (normalizarRespuesta y compañía) antes de llegar a una pantalla.

function esperaDeCabecera(cabeceras: unknown): number | undefined {
  const valor = (cabeceras as Record<string, unknown> | undefined)?.['retry-after'];
  const n = typeof valor === 'string' || typeof valor === 'number' ? Number(valor) : Number.NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function traducir(error: unknown): ErrorReporteApp {
  if (error instanceof ErrorReporteApp) return error;
  if (error instanceof RespuestaNoValida) return new ErrorReporteApp(mensajeParaCodigo('RESPUESTA_INVALIDA'), 'RESPUESTA_INVALIDA', undefined, true);
  if (!isAxiosError(error)) return new ErrorReporteApp(MENSAJE_GENERICO, 'NO_DISPONIBLE', undefined, false);

  const respuesta = error.response;
  if (!respuesta) {
    const agotado = error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT';
    const code = agotado ? 'TIEMPO_AGOTADO' : 'SIN_CONEXION';
    return new ErrorReporteApp(mensajeParaCodigo(code), code, undefined, false);
  }

  const cuerpo = (typeof respuesta.data === 'object' && respuesta.data !== null ? respuesta.data : {}) as {
    code?: unknown;
    message?: unknown;
    esperaSegundos?: unknown;
    pendientes?: unknown;
  };
  const conocido = typeof cuerpo.code === 'string' && mensajeParaCodigo(cuerpo.code) !== MENSAJE_GENERICO;
  const code = typeof cuerpo.code === 'string' && cuerpo.code.length > 0 ? cuerpo.code : 'SIN_CODIGO';
  const pendientes = typeof cuerpo.pendientes === 'number' && Number.isInteger(cuerpo.pendientes) && cuerpo.pendientes > 0 ? cuerpo.pendientes : undefined;
  // Un code conocido siempre usa el texto del catálogo (en español). Sin code, el mensaje del backend si es texto corto.
  const mensaje = conocido
    ? mensajeParaCodigo(code, { pendientes })
    : typeof cuerpo.message === 'string' && cuerpo.message.trim().length > 0 && cuerpo.message.length <= 160
      ? cuerpo.message
      : MENSAJE_GENERICO;
  return new ErrorReporteApp(
    mensaje,
    code,
    respuesta.status,
    true,
    typeof cuerpo.esperaSegundos === 'number' ? cuerpo.esperaSegundos : esperaDeCabecera(respuesta.headers),
    pendientes,
  );
}

async function conTraduccion<T>(accion: () => Promise<T>): Promise<T> {
  try {
    return await accion();
  } catch (error) {
    throw traducir(error);
  }
}

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const esTexto = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const invalida = (): never => {
  throw new RespuestaNoValida();
};
const ESTADOS_HALLAZGO: readonly string[] = ['propuesto', 'confirmado', 'descartado', 'agregado_a_mano'];

// Texto opcional: en blanco = no se manda.
const texto = (v: string | undefined): { comentario?: string } => (typeof v === 'string' && v.trim() !== '' ? { comentario: v.trim() } : {});

const base = (servicioId: string) => `/servicios/${servicioId}/reporte-inicial`;

export const reporteApi = {
  // Conductor, cliente o administrador: la vista recortada según el rol ({ disponible: false } para el cliente si aún no se le envió).
  obtener: (servicioId: string): Promise<RespuestaReporte> => conTraduccion(async () => normalizarRespuesta((await api.get<unknown>(base(servicioId))).data)),

  // Conductor: crea o retoma el reporte (idempotente). `creado` = nació ahora (201) o ya existía (200).
  crear: (servicioId: string): Promise<{ vista: VistaReporte; creado: boolean }> =>
    conTraduccion(async () => {
      const res = await api.post<unknown>(base(servicioId), {});
      const vista = normalizarRespuesta(res.data);
      if (!vista.disponible) return invalida();
      return { vista, creado: res.status === 201 };
    }),

  agregarHallazgo: (servicioId: string, entrada: EntradaHallazgo): Promise<{ hallazgoId: string }> =>
    conTraduccion(async () => {
      const { data } = await api.post<unknown>(`${base(servicioId)}/hallazgos`, {
        fotoId: entrada.fotoId,
        tipo: entrada.tipo,
        ...(entrada.zona ? { zona: entrada.zona } : {}),
        ...texto(entrada.comentario),
      });
      if (!esObjeto(data) || !esTexto(data.hallazgoId)) return invalida();
      return { hallazgoId: data.hallazgoId };
    }),

  auditarHallazgo: (servicioId: string, hallazgoId: string, cambios: CambiosAuditoria): Promise<{ hallazgoId: string; estado: EstadoHallazgo }> =>
    conTraduccion(async () => {
      const { data } = await api.patch<unknown>(`${base(servicioId)}/hallazgos/${hallazgoId}`, {
        ...(cambios.estado ? { estado: cambios.estado } : {}),
        // Un comentario vacío SÍ se manda: así se borra el que había.
        ...(typeof cambios.comentario === 'string' ? { comentario: cambios.comentario.trim() } : {}),
      });
      if (!esObjeto(data) || !esTexto(data.hallazgoId) || typeof data.estado !== 'string' || !ESTADOS_HALLAZGO.includes(data.estado)) return invalida();
      return { hallazgoId: data.hallazgoId, estado: data.estado as EstadoHallazgo };
    }),

  enviar: (servicioId: string): Promise<ResultadoEnvio> =>
    conTraduccion(async () => {
      const { data } = await api.post<unknown>(`${base(servicioId)}/enviar`, {});
      if (!esObjeto(data) || typeof data.repetida !== 'boolean' || !(ESTADOS_REPORTE as readonly unknown[]).includes(data.estado)) return invalida();
      return { estado: data.estado as EstadoReporte, repetida: data.repetida };
    }),

  // Conductor: crea la versión siguiente desde una discrepancia.
  ajustar: (servicioId: string): Promise<ResultadoAjuste> =>
    conTraduccion(async () => {
      const { data } = await api.post<unknown>(`${base(servicioId)}/ajustar`, {});
      if (!esObjeto(data) || !esTexto(data.reporteId) || typeof data.repetida !== 'boolean') return invalida();
      return { reporteId: data.reporteId, repetida: data.repetida };
    }),

  // Cliente: acepta (con o sin correcciones) o no está de acuerdo.
  responder: (servicioId: string, entrada: EntradaRespuesta): Promise<ResultadoRespuesta> =>
    conTraduccion(async () => {
      const marcas = (entrada.marcas ?? []).map((m) => ({ hallazgoId: m.hallazgoId, noCoincide: m.noCoincide, ...texto(m.comentario) }));
      const agregados = (entrada.agregados ?? []).map((a) => ({ fotoId: a.fotoId, tipo: a.tipo, ...(a.zona ? { zona: a.zona } : {}), ...texto(a.comentario) }));
      const { data } = await api.post<unknown>(`${base(servicioId)}/responder`, {
        aceptar: entrada.aceptar,
        ...texto(entrada.comentario),
        ...(marcas.length > 0 ? { marcas } : {}),
        ...(agregados.length > 0 ? { agregados } : {}),
      });
      if (!esObjeto(data) || (data.resultado !== 'aceptado' && data.resultado !== 'con_discrepancia') || typeof data.repetida !== 'boolean') return invalida();
      return { resultado: data.resultado, repetida: data.repetida, conCorrecciones: data.conCorrecciones === true };
    }),

  // Conductor: marca como visto el aviso de la respuesta del cliente.
  marcarVisto: (servicioId: string): Promise<void> =>
    conTraduccion(async () => {
      await api.post<unknown>(`${base(servicioId)}/visto`, {});
    }),

  // URL firmada de vida corta (180 s) de una foto del reporte. No se guarda ni se muestra.
  url: (servicioId: string, fotoId: string): Promise<UrlFirmada> =>
    conTraduccion(async () => {
      const { data } = await api.get<unknown>(`${base(servicioId)}/fotos/${fotoId}/url`);
      if (!esObjeto(data) || !esTexto(data.url) || typeof data.expiraEnSegundos !== 'number' || !Number.isFinite(data.expiraEnSegundos)) return invalida();
      return { url: data.url, expiraEnSegundos: data.expiraEnSegundos };
    }),

  // Conductor: «Llevar al lavadero» (HU09: inspeccion_inicial → en_camino_lavadero). El servidor solo lo permite con el reporte ACEPTADO; si no, 409 en español.
  llevarAlLavadero: (servicioId: string): Promise<{ resultado: 'cambiado' | 'idempotente' }> =>
    conTraduccion(async () => {
      const { data } = await api.post<unknown>(`/servicios/${servicioId}/transicion`, { estadoEsperado: 'inspeccion_inicial', estadoDestino: 'en_camino_lavadero' });
      if (!esObjeto(data) || (data.resultado !== 'cambiado' && data.resultado !== 'idempotente')) return invalida();
      return { resultado: data.resultado };
    }),

  // Conductor: respuestas del cliente sin marcar como vistas (banner del panel).
  avisos: (): Promise<AvisoDelConductor[]> => conTraduccion(async () => normalizarAvisos((await api.get<unknown>('/reportes-inicial/avisos')).data)),

  // Cliente: reportes enviados que todavía no respondió (banner y recordatorio).
  pendientes: (): Promise<PendienteDelCliente[]> => conTraduccion(async () => normalizarPendientes((await api.get<unknown>('/reportes-inicial/pendientes')).data)),

  // D13: la bandeja de notificaciones del usuario (más nuevas primero) y marcar una leída (no se borra).
  notificaciones: (): Promise<NotificacionReporte[]> => conTraduccion(async () => leerNotificaciones((await api.get<unknown>('/reportes-inicial/notificaciones')).data)),
  marcarNotificacionLeida: (id: string): Promise<void> =>
    conTraduccion(async () => {
      await api.post<unknown>(`/reportes-inicial/notificaciones/${encodeURIComponent(id)}/leida`, {});
    }),
};
