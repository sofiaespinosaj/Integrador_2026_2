import * as FileSystem from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import { api } from '@/core/api/client';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';
import { obtenerSupabaseConToken } from '@/core/lib/supabase';
import type {
  ActualizarEstadoLavaderoInput,
  ActualizarLavaderoInput,
  ActualizarTipoLavadoInput,
  AsignarLavaderoRequest,
  CrearLavaderoInput,
  CrearTipoLavadoInput,
  LavaderoSalida,
  ServicioOperativoLavadero,
  TipoLavadoLavadero,
} from '../domain/lavadero';
import { LAVADEROS_FALLBACK, TIPOS_LAVADERO_FALLBACK } from '../domain/catalogo';

export { LAVADEROS_FALLBACK, TIPOS_LAVADERO_FALLBACK };

export const BUCKET_LAVADEROS_FOTOS = 'lavaderos-fotos';

export async function getCatalogoLavaderos(): Promise<LavaderoSalida[]> {
  try {
    const { data } = await api.get<LavaderoSalida[]>('/lavaderos');
    if (Array.isArray(data) && data.length > 0) {
      return data;
    }
    return LAVADEROS_FALLBACK;
  } catch (error: any) {
    console.warn('[getCatalogoLavaderos] Error en API, usando lavaderos aliados de referencia:', error.message);
    return LAVADEROS_FALLBACK;
  }
}

export async function getLavaderoPorId(id: string): Promise<LavaderoSalida> {
  try {
    const { data } = await api.get<LavaderoSalida>(`/lavaderos/${id}`);
    return data;
  } catch (error: any) {
    console.warn(`[getLavaderoPorId] Error obteniendo lavadero ${id}, buscando en catálogo local.`);
    const encontrado = LAVADEROS_FALLBACK.find((l) => l.id === id);
    if (encontrado) return encontrado;
    throw error;
  }
}

export async function getTiposLavadoPorLavadero(lavaderoId: string): Promise<TipoLavadoLavadero[]> {
  try {
    const { data } = await api.get<TipoLavadoLavadero[]>(`/lavaderos/${lavaderoId}/tipos-lavado`);
    if (Array.isArray(data) && data.length > 0) {
      return data;
    }
    return TIPOS_LAVADERO_FALLBACK[lavaderoId] || [];
  } catch {
    console.warn(`[getTiposLavadoPorLavadero] Error en API para lavadero ${lavaderoId}, usando paquetes locales.`);
    return TIPOS_LAVADERO_FALLBACK[lavaderoId] || [];
  }
}

export async function asignarLavadero(req: AsignarLavaderoRequest): Promise<LavaderoSalida> {
  try {
    const { data } = await api.post<LavaderoSalida>('/lavaderos/asignar', req);
    return data;
  } catch (error: any) {
    console.error(
      '[asignarLavadero] Error al asignar lavadero:',
      error.response?.data ?? error.message ?? error,
    );
    throw error;
  }
}

/**
 * HU20: Lectura segura de archivo local a ArrayBuffer compatible con Web y Móvil.
 */
async function leerArchivoComoArrayBuffer(uri: string): Promise<ArrayBuffer> {
  if (uri.startsWith('blob:') || uri.startsWith('data:')) {
    const res = await fetch(uri);
    return await res.arrayBuffer();
  }
  try {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return decode(base64);
  } catch {
    const res = await fetch(uri);
    return await res.arrayBuffer();
  }
}

/**
 * HU20: Sube la foto del establecimiento a Supabase Storage y retorna la URL pública permanente.
 */
export async function subirFotoLavadero(localUri: string): Promise<string> {
  const token = await tokenStorage.getAccess();
  if (!token) throw new Error('Tu sesión ha expirado. Inicia sesión nuevamente.');

  const clienteSupabase = obtenerSupabaseConToken(token);
  const { data: authData } = await clienteSupabase.auth.getUser();
  const userId = authData?.user?.id;
  if (!userId) throw new Error('No se pudo identificar al usuario autenticado.');

  const arrayBuffer = await leerArchivoComoArrayBuffer(localUri);
  const extension = 'jpg';
  const nombreArchivo = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${extension}`;
  const rutaEnBucket = `locales/${userId}/${nombreArchivo}`;

  const { error: subidaError } = await clienteSupabase.storage
    .from(BUCKET_LAVADEROS_FOTOS)
    .upload(rutaEnBucket, arrayBuffer, {
      contentType: 'image/jpeg',
      upsert: false,
    });

  if (subidaError) {
    throw new Error(`Error al subir la foto a Supabase Storage: ${subidaError.message}`);
  }

  const { data } = clienteSupabase.storage
    .from(BUCKET_LAVADEROS_FOTOS)
    .getPublicUrl(rutaEnBucket);

  return data.publicUrl;
}

/**
 * HU20: Registra un lavadero en el backend asociado al usuario autenticado.
 */
export async function crearLavadero(datos: CrearLavaderoInput): Promise<LavaderoSalida> {
  const { data } = await api.post<LavaderoSalida>('/lavaderos', datos);
  return data;
}

/**
 * HU20: Registra un tipo de lavado en el catálogo del lavadero.
 */
export async function crearTipoLavado(
  lavaderoId: string,
  datos: CrearTipoLavadoInput,
): Promise<TipoLavadoLavadero> {
  const { data } = await api.post<TipoLavadoLavadero>(`/lavaderos/${lavaderoId}/tipos-lavado`, datos);
  return data;
}

/**
 * HU20: Actualiza el estado y la visibilidad en catálogo del lavadero.
 */
export async function actualizarEstadoLavadero(
  lavaderoId: string,
  input: ActualizarEstadoLavaderoInput,
): Promise<LavaderoSalida> {
  const { data } = await api.patch<LavaderoSalida>(`/lavaderos/${lavaderoId}/estado`, input);
  return data;
}

/**
 * HU20: Consulta el lavadero asociado al usuario autenticado actual.
 */
export async function getMiLavadero(): Promise<LavaderoSalida | null> {
  try {
    const { data } = await api.get<LavaderoSalida>('/lavaderos/mi-lavadero');
    return data;
  } catch (error: any) {
    if (error?.response?.status === 404) {
      return null;
    }
    throw error;
  }
}

/**
 * HU24: Actualiza la información operativa del lavadero asociado al encargado autenticado.
 */
export async function actualizarMiLavadero(
  datos: ActualizarLavaderoInput,
  lavaderoId?: string,
): Promise<LavaderoSalida> {
  try {
    const { data } = await api.patch<LavaderoSalida>('/lavaderos/mi-lavadero', datos);
    return data;
  } catch (error: any) {
    if ((error?.response?.status === 404 || error?.status === 404) && lavaderoId) {
      const { data } = await api.patch<LavaderoSalida>(`/lavaderos/${lavaderoId}`, datos);
      return data;
    }
    throw error;
  }
}


/**
 * HU24: Actualiza un tipo de lavado en el catálogo del lavadero.
 */
export async function actualizarTipoLavado(
  lavaderoId: string,
  tipoId: string,
  datos: ActualizarTipoLavadoInput,
): Promise<TipoLavadoLavadero> {
  const { data } = await api.patch<TipoLavadoLavadero>(
    `/lavaderos/${lavaderoId}/tipos-lavado/${tipoId}`,
    datos,
  );
  return data;
}

/**
 * HU24: Elimina un tipo de lavado del catálogo del lavadero.
 */
export async function eliminarTipoLavado(
  lavaderoId: string,
  tipoId: string,
): Promise<void> {
  await api.delete(`/lavaderos/${lavaderoId}/tipos-lavado/${tipoId}`);
}

/**
 * HU24: Obtiene los servicios asignados al lavadero filtrados por activos o historial.
 * Resguarda la privacidad del cliente al retornar únicamente datos operativos permitidos.
 */
export async function getServiciosLavadero(
  filtro: 'activos' | 'historial' = 'activos',
): Promise<ServicioOperativoLavadero[]> {
  const { data } = await api.get<ServicioOperativoLavadero[]>('/lavaderos/mi-lavadero/servicios', {
    params: { filtro },
  });
  return data;
}


export interface ItemLiquidacionLavadero {
  id: string;
  servicioId: string;
  montoTotal: number;
  porcentajeLavadero: number;
  montoNetoLavadero: number;
  estadoPagoLavadero: 'pendiente' | 'liquidado';
  createdAt: string;
  liquidadoAt?: string | null;
}

export interface ResumenGananciasLavadero {
  saldoPendiente: number;
  saldoLiquidado: number;
  totalGanado: number;
  serviciosCompletados: number;
  liquidaciones: ItemLiquidacionLavadero[];
}

/**
 * Obtiene el resumen financiero de ganancias acumuladas y liquidaciones del lavadero aliado.
 */
export async function getMisGananciasLavadero(): Promise<ResumenGananciasLavadero> {
  const { data } = await api.get<ResumenGananciasLavadero>('/lavaderos/mis-ganancias');
  return data;
}
