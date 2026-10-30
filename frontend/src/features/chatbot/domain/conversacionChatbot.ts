export interface PeticionChatbot {
  usuario_id: string | null;
  session_id: string;
  mensaje_usuario: string;
}

export interface RespuestaChatbot {
  ok: boolean;
  respuesta: string;
  requiere_humano: boolean;
}

export interface MensajeChatUI {
  id: string;
  emisor: 'usuario' | 'asistente' | 'sistema';
  texto: string;
  mostrarBotonPqrs?: boolean;
}

export const MAX_LONGITUD_MENSAJE_CHATBOT = 500;

export const MSG_CHATBOT_NO_CONFIGURADO =
  'El servicio de asistencia virtual no está configurado (EXPO_PUBLIC_CHATBOT_WEBHOOK_URL).';

export const MSG_MENSAJE_INVALIDO_CHATBOT =
  'El mensaje no puede estar vacío ni superar los 500 caracteres.';

export const MSG_ERROR_CONEXION_CHATBOT =
  'No pudimos conectar con el asistente en este momento. Intenta de nuevo en unos segundos.';

export const MSG_RESPUESTA_INVALIDA_CHATBOT =
  'Respuesta inválida del asistente virtual.';

export const MENSAJE_BIENVENIDA: MensajeChatUI = {
  id: 'msg-bienvenida',
  emisor: 'asistente',
  texto:
    '¡Hola! Soy el asistente virtual de FlashWash. ¿Tienes dudas sobre cómo iniciar sesión, registrarte o solicitar un lavado en Manizales y Villamaría?',
};

export const TEXTO_ESCALAMIENTO_PQRS =
  'Tu consulta requiere atención personalizada de nuestro equipo humano. Puedes radicar una solicitud oficial en el módulo de PQRS.';

export function mensajeErrorChatbot(error: unknown): string {
  if (
    error instanceof Error &&
    (error.message === MSG_CHATBOT_NO_CONFIGURADO ||
      error.message === MSG_MENSAJE_INVALIDO_CHATBOT ||
      error.message === MSG_RESPUESTA_INVALIDA_CHATBOT)
  ) {
    return error.message;
  }
  return MSG_ERROR_CONEXION_CHATBOT;
}

export function esVisibleChatbotParaUsuario(estado: string, rol?: string | null): boolean {
  return !(estado === 'conSesion' && rol !== 'cliente');
}

export function puedeEnviarMensajeChatbot(texto: string, enviando: boolean): boolean {
  const limpio = texto.trim();
  return Boolean(limpio) && limpio.length <= MAX_LONGITUD_MENSAJE_CHATBOT && !enviando;
}

export function construirMensajesRespuestaChatbot(
  res: RespuestaChatbot,
  generarId: (prefijo: string) => string,
): MensajeChatUI[] {
  const nuevosMensajes: MensajeChatUI[] = [
    {
      id: generarId('bot'),
      emisor: 'asistente',
      texto: res.respuesta,
    },
  ];

  if (res.requiere_humano) {
    nuevosMensajes.push({
      id: generarId('sys'),
      emisor: 'sistema',
      texto: TEXTO_ESCALAMIENTO_PQRS,
      mostrarBotonPqrs: true,
    });
  }

  return nuevosMensajes;
}

export function construirMensajeErrorChatbot(
  error: unknown,
  generarId: (prefijo: string) => string,
): MensajeChatUI {
  return {
    id: generarId('err'),
    emisor: 'sistema',
    texto: mensajeErrorChatbot(error),
  };
}

export function resolverAccionPqrsChatbot(estado: string): {
  rutaDestino: '/pqrs/nueva' | null;
  mostrarAvisoSinSesion: boolean;
} {
  if (estado === 'conSesion') {
    return { rutaDestino: '/pqrs/nueva', mostrarAvisoSinSesion: false };
  }
  return { rutaDestino: null, mostrarAvisoSinSesion: true };
}

export function construirSessionIdContextual(
  sessionIdBase: string,
  usuarioId?: string | null,
): string {
  const idLimpio = usuarioId?.trim();
  return idLimpio ? `${sessionIdBase}:${idLimpio}` : `${sessionIdBase}:anon`;
}

// Memoria efímera en ejecución por contexto de usuario ('anon' en login/registro o el UUID del cliente)
// para conservar el historial visual al navegar entre /login y /registro sin mezclar cuentas distintas.
const historialPorContexto = new Map<string, MensajeChatUI[]>();

function claveContexto(usuarioId?: string | null): string {
  const idLimpio = usuarioId?.trim();
  return idLimpio ? `usr:${idLimpio}` : 'anon';
}

export function obtenerHistorialChatbot(usuarioId?: string | null): MensajeChatUI[] {
  const clave = claveContexto(usuarioId);
  return historialPorContexto.get(clave) ?? [MENSAJE_BIENVENIDA];
}

export function guardarHistorialChatbot(
  usuarioId: string | null | undefined,
  mensajes: MensajeChatUI[],
): void {
  const clave = claveContexto(usuarioId);
  historialPorContexto.set(clave, mensajes);
}

export function limpiarHistorialChatbot(usuarioId?: string | null): void {
  if (usuarioId === undefined) {
    historialPorContexto.clear();
    return;
  }
  historialPorContexto.delete(claveContexto(usuarioId));
}

