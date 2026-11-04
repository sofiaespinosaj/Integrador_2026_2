import { isAxiosError } from 'axios';
import { api, mensajeDeError } from '@/core/api/client';
import { aResumen, type ResumenVista } from '../domain/resumen';

// HU44 · T-09 — Cliente de la API de la foto de perfil propia (RF-01, RF-02, RF-13).
export interface FotoPerfilRespuesta {
  tieneFoto: boolean;
  url: string | null;
  expiraEnSegundos: number;
}

export const MENSAJE_SIN_CONEXION = 'Sin conexión. Revisa tu internet e inténtalo de nuevo.';
const MENSAJE_GENERICO = 'No pudimos completar la operación. Inténtalo de nuevo.';

// Mensaje para la persona. La API ya responde en español (400/413/422/429/503); aquí solo se cubren la falta de conexión (B7) y los
// errores que no traen mensaje. Nunca se muestran detalles técnicos.
export function mensajeFotoPerfil(error: unknown): string {
  if (isAxiosError(error)) {
    if (!error.response) return MENSAJE_SIN_CONEXION;
    const mensaje = (error.response.data as { message?: unknown } | undefined)?.message;
    if (typeof mensaje === 'string' && mensaje !== '') return mensaje;
    return MENSAJE_GENERICO;
  }
  const m = mensajeDeError(error);
  return m === 'Ocurrió un error inesperado. Intenta de nuevo' ? MENSAJE_GENERICO : m;
}

// Valida lo que llega del servidor: si no tiene la forma esperada, se trata como error (no se pinta una URL inventada).
function aRespuesta(datos: unknown): FotoPerfilRespuesta {
  const d = (typeof datos === 'object' && datos !== null ? datos : {}) as Record<string, unknown>;
  if (typeof d.tieneFoto !== 'boolean') throw new Error('Respuesta no válida');
  const url = typeof d.url === 'string' && d.url !== '' ? d.url : null;
  if (d.tieneFoto && url === null) throw new Error('Respuesta no válida');
  return {
    tieneFoto: d.tieneFoto,
    url: d.tieneFoto ? url : null,
    expiraEnSegundos: typeof d.expiraEnSegundos === 'number' && Number.isFinite(d.expiraEnSegundos) ? d.expiraEnSegundos : 0,
  };
}

export async function obtenerMiFoto(): Promise<FotoPerfilRespuesta> {
  const res = await api.get<unknown>('/perfil/foto');
  return aRespuesta(res.data);
}

export async function subirMiFoto(uri: string): Promise<FotoPerfilRespuesta> {
  const formulario = new FormData();
  formulario.append('file', { uri, name: 'perfil.jpg', type: 'image/jpeg' } as unknown as Blob);
  const res = await api.put<unknown>('/perfil/foto', formulario, {
    headers: { 'Content-Type': 'multipart/form-data' },
    transformRequest: (d) => d,
    timeout: 60_000,
  });
  return aRespuesta(res.data);
}

export async function quitarMiFoto(): Promise<FotoPerfilRespuesta> {
  const res = await api.delete<unknown>('/perfil/foto');
  return aRespuesta(res.data);
}

// ---------------------------------------------------------------------------------------------- conductor asignado (E2)
// GET /servicios/:id/conductor — el conductor del servicio del cliente: nombre completo y foto (URL firmada de 120 s, o null).
export interface ConductorAsignado {
  nombre: string;
  apellido: string;
  nombreCompleto: string;
  fotoUrl: string | null;
  // Resumen de verificación (RF-08): null si el servidor no lo manda (interruptor apagado, conductor no verificado, etc.).
  resumen: ResumenVista | null;
}

function aConductor(datos: unknown): ConductorAsignado {
  const d = (typeof datos === 'object' && datos !== null ? datos : {}) as { conductor?: unknown; resumenRegulatorio?: unknown };
  const c = (typeof d.conductor === 'object' && d.conductor !== null ? d.conductor : null) as Record<string, unknown> | null;
  if (!c || typeof c.nombreCompleto !== 'string') throw new Error('Respuesta no válida');
  const texto = (v: unknown) => (typeof v === 'string' ? v : '');
  const url = typeof c.fotoUrl === 'string' && c.fotoUrl.startsWith('https://') ? c.fotoUrl : null;
  return { nombre: texto(c.nombre), apellido: texto(c.apellido), nombreCompleto: c.nombreCompleto, fotoUrl: url, resumen: aResumen(d.resumenRegulatorio) };
}

// null = no hay datos que mostrar (404: sin conductor, servicio fuera de los estados con conductor visible o ajeno). Cualquier otro
// error se propaga para que quien llama conserve lo que ya tenía.
export async function obtenerConductorAsignado(servicioId: string): Promise<ConductorAsignado | null> {
  try {
    const res = await api.get<unknown>(`/servicios/${encodeURIComponent(servicioId)}/conductor`);
    return aConductor(res.data);
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  }
}
