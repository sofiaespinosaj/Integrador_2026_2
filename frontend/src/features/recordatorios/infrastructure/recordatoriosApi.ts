import { api } from '@/core/api/client';
import { obtenerSupabaseConToken } from '@/core/lib/supabase';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';
import { parsearRecordatorio, type RecordatorioItem } from '../domain/recordatorio';

/**
 * Consulta la preferencia actual `recibir_recordatorios_lavado` del cliente.
 */
export async function obtenerPreferenciaRecordatorios(): Promise<boolean> {
  const token = await tokenStorage.getAccess();
  if (!token) return true;

  try {
    const supabase = obtenerSupabaseConToken(token);
    const { data: usuario } = await supabase.auth.getUser();
    if (usuario?.user?.id) {
      const { data, error } = await supabase
        .from('clientes')
        .select('recibir_recordatorios_lavado')
        .eq('user_id', usuario.user.id)
        .maybeSingle();

      if (!error && data && data.recibir_recordatorios_lavado !== null) {
        return Boolean(data.recibir_recordatorios_lavado);
      }
    }
  } catch {
    // Si falla Supabase directo, intentar endpoint backend
  }

  try {
    const { data } = await api.get<{ recibir_recordatorios_lavado: boolean }>('/recordatorios/preferencia');
    return data.recibir_recordatorios_lavado ?? true;
  } catch {
    return true;
  }
}

/**
 * Actualiza en tiempo real la preferencia `recibir_recordatorios_lavado` mediante un UPDATE
 * en la tabla `clientes` (o endpoint correspondiente).
 */
export async function actualizarPreferenciaRecordatorios(recibir: boolean): Promise<boolean> {
  const token = await tokenStorage.getAccess();
  if (!token) throw new Error('No hay sesión activa');

  let actualizadoEnSupabase = false;

  try {
    const supabase = obtenerSupabaseConToken(token);
    const { data: usuario } = await supabase.auth.getUser();

    if (usuario?.user?.id) {
      const { error } = await supabase
        .from('clientes')
        .update({ recibir_recordatorios_lavado: recibir })
        .eq('user_id', usuario.user.id);

      if (!error) {
        actualizadoEnSupabase = true;
      }
    }
  } catch {
    // Continuar con fallback API
  }

  if (!actualizadoEnSupabase) {
    const { data } = await api.patch<{ exito: boolean; recibir_recordatorios_lavado: boolean }>(
      '/recordatorios/preferencia',
      { recibir_recordatorios_lavado: recibir },
    );
    return data.exito;
  }

  return true;
}

/**
 * Lista los recordatorios predictivos recibidos por el usuario.
 */
export async function listarRecordatorios(): Promise<RecordatorioItem[]> {
  const token = await tokenStorage.getAccess();
  if (!token) return [];

  try {
    const supabase = obtenerSupabaseConToken(token);
    const { data: usuario } = await supabase.auth.getUser();

    if (usuario?.user?.id) {
      const { data, error } = await supabase
        .from('recordatorios_lavado')
        .select('*')
        .eq('user_id', usuario.user.id)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        return data.map(parsearRecordatorio).filter((r): r is RecordatorioItem => r !== null);
      }
    }
  } catch {
    // Fallback API
  }

  try {
    const { data } = await api.get<unknown[]>('/recordatorios/mis-recordatorios');
    if (Array.isArray(data)) {
      return data.map(parsearRecordatorio).filter((r): r is RecordatorioItem => r !== null);
    }
  } catch {
    // Sin conexión
  }

  return [];
}

/**
 * Marca como leído un recordatorio.
 */
export async function marcarRecordatorioLeido(id: string): Promise<boolean> {
  const token = await tokenStorage.getAccess();
  if (!token) return false;

  try {
    const supabase = obtenerSupabaseConToken(token);
    const { data: usuario } = await supabase.auth.getUser();
    if (usuario?.user?.id) {
      const { error } = await supabase
        .from('recordatorios_lavado')
        .update({ leida: true })
        .eq('id', id)
        .eq('user_id', usuario.user.id);

      if (!error) return true;
    }
  } catch {
    // Fallback API
  }

  try {
    const { data } = await api.patch<{ exito: boolean }>(`/recordatorios/${encodeURIComponent(id)}/leer`);
    return data.exito;
  } catch {
    return false;
  }
}

