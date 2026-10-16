export type ModoChat = 'deshabilitado' | 'activo' | 'solo_lectura';

export interface MensajeUI {
  id: string;
  servicioId: string;
  remitenteId: string;
  remitenteNombre: string;
  remitenteRol: 'cliente' | 'conductor' | 'admin';
  contenido: string;
  leidoAt: string | null;
  createdAt: string;
  // Estado local para retroalimentación visual inmediata
  estadoEnvio?: 'enviando' | 'enviado' | 'fallido';
}

export interface ParticipanteChatUI {
  id: string;
  nombre: string;
  rol: 'cliente' | 'conductor';
}

export interface EstadoChatServicioUI {
  servicioId: string;
  modo: ModoChat;
  motivo: string | null;
  estadoServicio: string;
  otroParticipante: ParticipanteChatUI | null;
}

export interface NotificacionChatUI {
  id: string;
  servicioId: string;
  remitenteId: string;
  remitenteNombre: string;
  remitenteRol: string;
  contenido: string;
  creadoAt: string;
}
