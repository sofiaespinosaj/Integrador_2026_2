export type ModoChat = 'deshabilitado' | 'activo' | 'solo_lectura';

export interface Mensaje {
  id: string;
  servicioId: string;
  remitenteId: string;
  remitenteNombre: string;
  remitenteRol: 'cliente' | 'conductor' | 'admin';
  contenido: string;
  leidoAt: string | null;
  createdAt: string;
}

export interface ParticipanteChat {
  id: string;
  nombre: string;
  rol: 'cliente' | 'conductor';
}

export interface EstadoChatServicio {
  servicioId: string;
  modo: ModoChat;
  motivo: string | null;
  estadoServicio: string;
  otroParticipante: ParticipanteChat | null;
}

export interface NuevoMensajeDatos {
  id?: string;
  servicioId: string;
  remitenteId: string;
  contenido: string;
}

export interface HistorialChatAdmin {
  servicioId: string;
  estadoServicio: string;
  cliente: { id: string; nombre: string; cedula?: string };
  conductor: { id: string; nombre: string; cedula?: string } | null;
  mensajes: Mensaje[];
}

export interface ServicioChatInfo {
  id: string;
  estado: string;
  clienteId: string;
  clienteUserId: string;
  clienteNombre: string;
  conductorId: string | null;
  conductorUserId: string | null;
  conductorNombre: string | null;
}

export interface NotificacionChat {
  id: string;
  servicioId: string;
  remitenteId: string;
  remitenteNombre: string;
  remitenteRol: string;
  contenido: string;
  creadoAt: string;
}
