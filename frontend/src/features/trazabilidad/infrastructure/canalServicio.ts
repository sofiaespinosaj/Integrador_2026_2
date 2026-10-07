import { obtenerSupabase } from '@/core/lib/supabase';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';

// Estados del canal que importan al respaldo: `SUBSCRIBED` es en vivo; los otros tres, caída.
export type EstadoCanal = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED';

export interface ManejadoresCanal {
  // Avisa SIN datos: el evento trae la fila del servicio (con la dirección), así que ni se lee ni se registra. Solo
  // dispara una relectura por la API.
  onCambio: () => void;
  onEstado: (estado: EstadoCanal) => void;
}

export interface CanalServicio {
  // Le da al canal el access token nuevo cuando la sesión se renueva.
  renovarToken: (accessToken: string) => void;
  cerrar: () => void;
}

// Cómo se abre un canal para un servicio. El hook recibe esto por parámetro para probarse con un canal simulado.
export type FabricaCanal = (servicioId: string, manejadores: ManejadoresCanal) => Promise<CanalServicio>;

const ESTADOS: readonly string[] = ['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'];

// ÚNICO archivo que toca supabase-js para Realtime. Suscribe a los UPDATE de `public.servicios` filtrados por el id.
// Realtime aplica la RLS con el token del usuario: sin `setAuth` no llega nada.
export const abrirCanalServicio: FabricaCanal = async (servicioId, { onCambio, onEstado }) => {
  const supabase = obtenerSupabase();
  const accessToken = await tokenStorage.getAccess();
  if (accessToken) await supabase.realtime.setAuth(accessToken);

  const canal = supabase
    .channel(`servicio-${servicioId}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'servicios', filter: `id=eq.${servicioId}` },
      () => onCambio(),
    )
    .subscribe((estado) => {
      if (ESTADOS.includes(estado)) onEstado(estado as EstadoCanal);
    });

  return {
    renovarToken: (token) => {
      void supabase.realtime.setAuth(token);
    },
    cerrar: () => {
      void supabase.removeChannel(canal);
    },
  };
};
