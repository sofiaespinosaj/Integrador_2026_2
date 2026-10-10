import { obtenerSupabase } from '@/core/lib/supabase';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';

export interface CanalConductor {
  cerrar: () => void;
}

export type FabricaCanalConductor = (userId: string, onCambio: () => void) => Promise<CanalConductor>;

// `conductorId` es el id de `conductores` (el `conductor_id` de los servicios), no el del usuario.
export type FabricaCanalServiciosConductor = (conductorId: string, onCambio: () => void) => Promise<CanalConductor>;

/**
 * Abre un canal de Supabase Realtime para escuchar cambios en vivo en las tablas
 * `conductores` y `licencias_conduccion` y actualizar la pantalla en tiempo real (HU11).
 */
export const abrirCanalConductor: FabricaCanalConductor = async (userId, onCambio) => {
  const supabase = obtenerSupabase();
  const accessToken = await tokenStorage.getAccess();
  if (accessToken) {
    try {
      await supabase.realtime.setAuth(accessToken);
    } catch {
      // Ignorar fallo de autenticación de canal si el token no es válido temporalmente
    }
  }

  const canal = supabase
    .channel(`conductor-realtime-${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'conductores', filter: `user_id=eq.${userId}` },
      () => onCambio(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'licencias_conduccion' },
      () => onCambio(),
    )
    .subscribe();

  return {
    cerrar: () => {
      void supabase.removeChannel(canal);
    },
  };
};

/**
 * HU29: escucha los cambios de los servicios asignados al conductor (p. ej. el cliente cancela) para que el panel quite el
 * servicio sin recargar a mano. Realtime aplica la RLS con el token del usuario. El evento trae la fila del servicio (con la
 * dirección): NO se lee ni se registra; solo dispara `onCambio()` para releer por la API. Si el canal falla, el panel se
 * actualiza en la siguiente carga.
 */
export const abrirCanalServiciosConductor: FabricaCanalServiciosConductor = async (conductorId, onCambio) => {
  const supabase = obtenerSupabase();
  const accessToken = await tokenStorage.getAccess();
  if (accessToken) {
    try {
      await supabase.realtime.setAuth(accessToken);
    } catch {
      // Ignorar fallo de autenticación de canal si el token no es válido temporalmente
    }
  }

  const canal = supabase
    .channel(`servicios-conductor-${conductorId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'servicios', filter: `conductor_id=eq.${conductorId}` },
      () => onCambio(),
    )
    .subscribe();

  return {
    cerrar: () => {
      void supabase.removeChannel(canal);
    },
  };
};
