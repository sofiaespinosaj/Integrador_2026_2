import { obtenerSupabase } from '@/core/lib/supabase';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';

export interface CanalConductor {
  cerrar: () => void;
}

export type FabricaCanalConductor = (userId: string, onCambio: () => void) => Promise<CanalConductor>;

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
