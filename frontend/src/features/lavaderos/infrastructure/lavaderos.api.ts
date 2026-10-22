import * as FileSystem from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import { api } from '@/core/api/client';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';
import { obtenerSupabaseConToken } from '@/core/lib/supabase';
import type {
  ActualizarEstadoLavaderoInput,
  AsignarLavaderoRequest,
  CrearLavaderoInput,
  CrearTipoLavadoInput,
  LavaderoSalida,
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

  const arrayBuffer = await leerArchivoComoArrayBuffer(localUri);
  const extension = 'jpg';
  const nombreArchivo = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${extension}`;
  const rutaEnBucket = `locales/${nombreArchivo}`;

  const clienteSupabase = obtenerSupabaseConToken(token);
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
 * HU20: Registra un lavadero en la base de datos asociado al usuario autenticado.
 */
export async function crearLavadero(datos: CrearLavaderoInput): Promise<LavaderoSalida> {
  try {
    const { data } = await api.post<LavaderoSalida>('/lavaderos', datos);
    return data;
  } catch (apiError: any) {
    console.warn('[crearLavadero] Intento vía API falló, reintentando con cliente Supabase autenticado RLS:', apiError.message);
    const token = await tokenStorage.getAccess();
    if (!token) throw apiError;

    const clienteSupabase = obtenerSupabaseConToken(token);
    const { data: authData } = await clienteSupabase.auth.getUser();
    const userId = authData?.user?.id;
    if (!userId) throw new Error('No se pudo identificar al usuario autenticado.');

    const { data, error } = await clienteSupabase
      .from('lavaderos')
      .insert({
        nombre: datos.nombre.trim(),
        nit: datos.nit.trim(),
        telefono: datos.telefono.trim(),
        horarios: datos.horarios.trim(),
        direccion: datos.direccion.trim(),
        latitud: datos.latitud,
        longitud: datos.longitud,
        foto_url: datos.fotoUrl ?? null,
        estado: 'inactivo',
        visible_en_catalogo: false,
        usuario_id: userId,
      })
      .select('id, nombre, direccion, latitud, longitud, telefono, horarios, estado, foto_url, visible_en_catalogo, usuario_id, nit')
      .single();

    if (error) {
      throw new Error(error.message || 'Error al guardar el lavadero en Supabase');
    }

    return {
      id: data.id,
      nombre: data.nombre,
      direccion: data.direccion,
      latitud: data.latitud ? Number(data.latitud) : null,
      longitud: data.longitud ? Number(data.longitud) : null,
      telefono: data.telefono,
      horarios: data.horarios,
      estado: data.estado,
      fotoUrl: data.foto_url ?? null,
      visibleEnCatalogo: data.visible_en_catalogo ?? false,
      usuarioId: data.usuario_id ?? null,
      nit: data.nit ?? null,
    };
  }
}

/**
 * HU20: Registra un tipo de lavado en el catálogo del lavadero.
 */
export async function crearTipoLavado(
  lavaderoId: string,
  datos: CrearTipoLavadoInput,
): Promise<TipoLavadoLavadero> {
  try {
    const { data } = await api.post<TipoLavadoLavadero>(`/lavaderos/${lavaderoId}/tipos-lavado`, datos);
    return data;
  } catch (apiError: any) {
    console.warn('[crearTipoLavado] Reintentando con cliente Supabase autenticado RLS:', apiError.message);
    const token = await tokenStorage.getAccess();
    if (!token) throw apiError;

    const clienteSupabase = obtenerSupabaseConToken(token);
    const { data, error } = await clienteSupabase
      .from('tipos_lavado')
      .insert({
        nombre: datos.nombre.trim(),
        descripcion: datos.descripcion.trim(),
        precio_base: datos.precioBase,
        duracion_minutos: datos.duracionMinutos,
        lavadero_id: lavaderoId,
        activo: datos.activo ?? true,
      })
      .select('id, nombre, descripcion, precio_base, duracion_minutos, lavadero_id, activo')
      .single();

    if (error) {
      throw new Error(error.message || 'Error al guardar el servicio en Supabase');
    }

    return {
      id: data.id,
      nombre: data.nombre,
      descripcion: data.descripcion ?? '',
      precioBase: Number(data.precio_base),
      duracionMinutos: Number(data.duracion_minutos ?? 45),
      lavaderoId: data.lavadero_id,
      activo: data.activo ?? true,
    };
  }
}

/**
 * HU20: Actualiza el estado y la visibilidad en catálogo del lavadero.
 */
export async function actualizarEstadoLavadero(
  lavaderoId: string,
  input: ActualizarEstadoLavaderoInput,
): Promise<LavaderoSalida> {
  try {
    const { data } = await api.patch<LavaderoSalida>(`/lavaderos/${lavaderoId}/estado`, input);
    return data;
  } catch (apiError: any) {
    console.warn('[actualizarEstadoLavadero] Reintentando con cliente Supabase autenticado RLS:', apiError.message);
    const token = await tokenStorage.getAccess();
    if (!token) throw apiError;

    const clienteSupabase = obtenerSupabaseConToken(token);
    const { data, error } = await clienteSupabase
      .from('lavaderos')
      .update({
        estado: input.estado,
        visible_en_catalogo: input.visibleEnCatalogo,
      })
      .eq('id', lavaderoId)
      .select('id, nombre, direccion, latitud, longitud, telefono, horarios, estado, foto_url, visible_en_catalogo, usuario_id, nit')
      .single();

    if (error) {
      throw new Error(error.message || 'Error al actualizar estado en Supabase');
    }

    return {
      id: data.id,
      nombre: data.nombre,
      direccion: data.direccion,
      latitud: data.latitud ? Number(data.latitud) : null,
      longitud: data.longitud ? Number(data.longitud) : null,
      telefono: data.telefono,
      horarios: data.horarios,
      estado: data.estado,
      fotoUrl: data.foto_url ?? null,
      visibleEnCatalogo: data.visible_en_catalogo ?? false,
      usuarioId: data.usuario_id ?? null,
      nit: data.nit ?? null,
    };
  }
}

/**
 * HU20: Consulta el lavadero asociado al usuario autenticado actual.
 */
export async function getMiLavadero(): Promise<LavaderoSalida | null> {
  try {
    const { data } = await api.get<LavaderoSalida>('/lavaderos/mi-lavadero');
    return data;
  } catch {
    const token = await tokenStorage.getAccess();
    if (!token) return null;

    const clienteSupabase = obtenerSupabaseConToken(token);
    const { data: authData } = await clienteSupabase.auth.getUser();
    const userId = authData?.user?.id;
    if (!userId) return null;

    const { data, error } = await clienteSupabase
      .from('lavaderos')
      .select('id, nombre, direccion, latitud, longitud, telefono, horarios, estado, foto_url, visible_en_catalogo, usuario_id, nit')
      .eq('usuario_id', userId)
      .maybeSingle();

    if (error || !data) return null;

    return {
      id: data.id,
      nombre: data.nombre,
      direccion: data.direccion,
      latitud: data.latitud ? Number(data.latitud) : null,
      longitud: data.longitud ? Number(data.longitud) : null,
      telefono: data.telefono,
      horarios: data.horarios,
      estado: data.estado,
      fotoUrl: data.foto_url ?? null,
      visibleEnCatalogo: data.visible_en_catalogo ?? false,
      usuarioId: data.usuario_id ?? null,
      nit: data.nit ?? null,
    };
  }
}
