import { api } from '@/core/api/client';
import type { EstadoChatServicioUI, MensajeUI, NotificacionChatUI } from '../domain/mensaje';

export interface RespuestaChatAPI {
  estado: EstadoChatServicioUI;
  mensajes: MensajeUI[];
}

export const chatApi = {
  async obtenerHistorialYEstado(servicioId: string): Promise<RespuestaChatAPI> {
    const { data } = await api.get<RespuestaChatAPI>(`/servicios/${servicioId}/chat`);
    return data;
  },

  async consultarEstado(servicioId: string): Promise<EstadoChatServicioUI> {
    const { data } = await api.get<EstadoChatServicioUI>(`/servicios/${servicioId}/chat/estado`);
    return data;
  },

  async enviarMensaje(servicioId: string, contenido: string): Promise<MensajeUI> {
    const { data } = await api.post<MensajeUI>(`/servicios/${servicioId}/chat/mensajes`, {
      contenido,
    });
    return data;
  },

  async marcarLeido(servicioId: string): Promise<{ actualizados: number }> {
    const { data } = await api.patch<{ actualizados: number }>(`/servicios/${servicioId}/chat/leido`);
    return data;
  },

  async obtenerNotificacionesNoLeidas(): Promise<NotificacionChatUI[]> {
    const { data } = await api.get<NotificacionChatUI[]>('/notificaciones');
    return data;
  },

  async obtenerHistorialAdmin(servicioId: string): Promise<{
    servicioId: string;
    estadoServicio: string;
    cliente: { id: string; nombre: string; cedula?: string };
    conductor: { id: string; nombre: string; cedula?: string } | null;
    mensajes: MensajeUI[];
  }> {
    const { data } = await api.get(`/admin/servicios/${servicioId}/chat`);
    return data;
  },
};
