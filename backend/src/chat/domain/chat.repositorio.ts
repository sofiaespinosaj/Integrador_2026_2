import type {
  HistorialChatAdmin,
  Mensaje,
  NotificacionChat,
  NuevoMensajeDatos,
  ServicioChatInfo,
} from './mensaje.js';

export abstract class ChatRepositorio {
  abstract obtenerServicioParaChat(servicioId: string): Promise<ServicioChatInfo | null>;
  abstract listarMensajes(servicioId: string): Promise<Mensaje[]>;
  abstract guardarMensaje(datos: NuevoMensajeDatos): Promise<Mensaje>;
  abstract marcarLeidos(servicioId: string, lectorUserId: string): Promise<number>;
  abstract obtenerHistorialAdmin(servicioId: string): Promise<HistorialChatAdmin | null>;
  abstract listarMensajesNoLeidos(userId: string, rolUsuario: string): Promise<NotificacionChat[]>;
}
