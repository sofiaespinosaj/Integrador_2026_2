import { api } from '@/core/api/client';
import { obtenerSupabaseConToken } from '@/core/lib/supabase';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';
import { parsearRecordatorio, type RecordatorioItem } from '../domain/recordatorio';

/**
 * Consulta la preferencia actual `recibir_recordatorios_lavado` del cliente.
 * Lanza un error si falla la conexión para evitar asumir un estado 'activo' falso en la UI.
 */
export async function obtenerPreferenciaRecordatorios(): Promise<boolean> {
  const token = await tokenStorage.getAccess();
  if (!token) throw new Error('No hay sesión activa');

  const { data } = await api.get<{ recibir_recordatorios_lavado: boolean }>('/recordatorios/preferencia');
  if (data?.recibir_recordatorios_lavado === undefined) {
    throw new Error('Respuesta inválida al consultar preferencia de recordatorios');
  }
  return Boolean(data.recibir_recordatorios_lavado);
}

/**
 * Actualiza la preferencia `recibir_recordatorios_lavado` a través del backend.
 * Cuenta como error si la llamada falla, si la respuesta indica exito: false o si no afecta filas.
 */
export async function actualizarPreferenciaRecordatorios(recibir: boolean): Promise<boolean> {
  const token = await tokenStorage.getAccess();
  if (!token) throw new Error('No hay sesión activa');

  const { data } = await api.patch<{ exito: boolean; recibir_recordatorios_lavado: boolean }>(
    '/recordatorios/preferencia',
    { recibir_recordatorios_lavado: recibir },
  );

  if (!data?.exito) {
    throw new Error('No se pudo actualizar la preferencia de recordatorios');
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
