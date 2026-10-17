import { obtenerSupabase } from '@/core/lib/supabase';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';
import type { MensajeUI } from '../domain/mensaje';

export type EstadoCanalChat = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED';

export interface FilaMensajeRealtime {
  id: string;
  servicio_id: string;
  remitente_id: string;
  contenido: string;
  leido_at: string | null;
  created_at: string;
}

export interface ManejadoresCanalChat {
  onNuevoMensaje: (mensaje: MensajeUI) => void;
  onMensajeActualizado: (mensaje: MensajeUI) => void;
  onEstado?: (estado: EstadoCanalChat) => void;
}

export interface CanalChat {
  renovarToken: (accessToken: string) => void;
  cerrar: () => void;
}

export type FabricaCanalChat = (
  servicioId: string,
  manejadores: ManejadoresCanalChat,
  nombreRemitenteDefault?: string,
) => Promise<CanalChat>;

const ESTADOS: readonly string[] = ['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'];

export const abrirCanalChat: FabricaCanalChat = async (
  servicioId,
  { onNuevoMensaje, onMensajeActualizado, onEstado },
  nombreRemitenteDefault = '',
) => {
  const supabase = obtenerSupabase();
  const accessToken = await tokenStorage.getAccess();
  if (accessToken) {
    await supabase.realtime.setAuth(accessToken);
  }

  // Limpiar cualquier canal previo existente con este servicioId para evitar el error:
  // "cannot add postgres_changes callbacks after subscribe()"
  const canalesExistentes = supabase.getChannels();
  for (const c of canalesExistentes) {
    if (c.topic.includes(`chat-`) && c.topic.includes(servicioId)) {
      try {
        await supabase.removeChannel(c);
      } catch {
        // Ignorar si ya estaba cerrado
      }
    }
  }

  // Usar identificador único con timestamp para garantizar un canal completamente nuevo
  const idUnico = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  const nombreCanal = `chat-sub-${servicioId}-${idUnico}`;

  const canal = supabase
    .channel(nombreCanal)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'mensajes',
        filter: `servicio_id=eq.${servicioId}`,
      },
      (payload) => {
        const fila = payload.new as FilaMensajeRealtime;
        if (!fila || !fila.id) return;
        const msg: MensajeUI = {
          id: fila.id,
          servicioId: fila.servicio_id,
          remitenteId: fila.remitente_id,
          remitenteNombre: nombreRemitenteDefault,
          remitenteRol: 'cliente',
          contenido: fila.contenido,
          leidoAt: fila.leido_at,
          createdAt: fila.created_at,
          estadoEnvio: 'enviado',
        };
        onNuevoMensaje(msg);
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'mensajes',
        filter: `servicio_id=eq.${servicioId}`,
      },
      (payload) => {
        const fila = payload.new as FilaMensajeRealtime;
        if (!fila || !fila.id) return;
        const msg: MensajeUI = {
          id: fila.id,
          servicioId: fila.servicio_id,
          remitenteId: fila.remitente_id,
          remitenteNombre: nombreRemitenteDefault,
          remitenteRol: 'cliente',
          contenido: fila.contenido,
          leidoAt: fila.leido_at,
          createdAt: fila.created_at,
          estadoEnvio: 'enviado',
        };
        onMensajeActualizado(msg);
      },
    )
    .subscribe((estado) => {
      if (ESTADOS.includes(estado) && onEstado) {
        onEstado(estado as EstadoCanalChat);
      }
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
