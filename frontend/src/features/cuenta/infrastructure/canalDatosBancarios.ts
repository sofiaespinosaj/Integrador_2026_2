import { obtenerSupabase } from '@/core/lib/supabase';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';

export interface CanalDatosBancarios {
  cerrar: () => void;
}

export type FabricaCanalDatosBancarios = (
  userId: string,
  onCambio: () => void,
) => Promise<CanalDatosBancarios>;

/**
 * Abre un canal de Supabase Realtime para escuchar cambios en vivo en la tabla
 * `datos_bancarios` del usuario (HU40) y actualizar el panel o perfil inmediatamente.
 */
export const abrirCanalDatosBancarios: FabricaCanalDatosBancarios = async (
  userId,
  onCambio,
) => {
  const supabase = obtenerSupabase();
  const accessToken = await tokenStorage.getAccess();
  if (accessToken) {
    try {
      await supabase.realtime.setAuth(accessToken);
    } catch {
      // Ignorar fallo de autenticación de canal si el token no es válido temporalmente
    }
  }

  const nombreCanal = `datos-bancarios-${userId}`;
  const canalExistente = supabase
    .getChannels()
    .find((c) => c.topic === `realtime:${nombreCanal}` || c.topic.includes(`datos-bancarios-${userId}`));
  if (canalExistente) {
    try {
      await supabase.removeChannel(canalExistente);
    } catch {
      // Ignorar si ya estaba cerrado
    }
  }

  const canal = supabase
    .channel(nombreCanal)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'datos_bancarios',
      },
      () => onCambio(),
    )
    .subscribe();

  return {
    cerrar: () => {
      void supabase.removeChannel(canal);
    },
  };
};
