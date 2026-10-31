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
export const MAX_PETICIONES_POR_MINUTO_CHATBOT = 10;
export const VENTANA_RATE_LIMIT_CHATBOT_MS = 60_000;

export const MSG_CHATBOT_NO_CONFIGURADO =
  'El servicio de asistencia virtual no está configurado (EXPO_PUBLIC_CHATBOT_WEBHOOK_URL).';

export const MSG_MENSAJE_INVALIDO_CHATBOT =
  'El mensaje no puede estar vacío ni superar los 500 caracteres.';

export const MSG_LIMITE_PETICIONES_CHATBOT =
  'Has enviado demasiadas consultas seguidas. Espera un momento antes de intentar de nuevo.';

export const MSG_ERROR_CONEXION_CHATBOT =
  'No pudimos conectar con el asistente en este momento. Intenta de nuevo en unos segundos o radica una PQRS.';

export const MSG_RESPUESTA_INVALIDA_CHATBOT =
  'Respuesta inválida del asistente virtual.';

export const MENSAJE_BIENVENIDA: MensajeChatUI = {
  id: 'msg-bienvenida',
  emisor: 'asistente',
  texto:
    '¡Hola! Soy el asistente virtual de LavaCarTi. ¿Tienes dudas sobre cómo iniciar sesión, registrarte o solicitar un lavado en Manizales y Villamaría?',
};

export const TEXTO_ESCALAMIENTO_PQRS =
  'Tu consulta requiere atención personalizada de nuestro equipo humano. Puedes radicar una solicitud oficial en el módulo de PQRS.';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Convierte el valor devuelto por el webhook (booleano o texto) a booleano estricto.
 * Acepta únicamente `true` o `'true'` (insensible a mayúsculas); `'false'` se evalúa como `false`.
 */
export function interpretarBooleanoWebhook(valor: unknown): boolean {
  if (typeof valor === 'boolean') return valor;
  if (typeof valor === 'string') return valor.trim().toLowerCase() === 'true';
  return false;
}

/**
 * Normaliza el `usuario_id` para enviar solo un UUID válido o `null` cuando no hay sesión.
 */
export function normalizarUsuarioIdWebhook(usuarioId?: string | null): string | null {
  const limpio = usuarioId?.trim() ?? '';
  if (!limpio) return null;
  return UUID_REGEX.test(limpio) ? limpio : null;
}

/**
 * Limpia marcas específicas de formato Markdown crudo (`**texto**`, `__texto__`,
 * `` `texto` `` y encabezados `#` al inicio de línea) sin alterar caracteres
 * legítimos sueltos como `#1001`, `2*3` o guiones bajos en correos.
 */
export function limpiarFormatoRespuesta(texto: string): string {
  return texto
    .replace(/```[a-zA-Z]*\n?/g, '')
    .replace(/```/g, '')
    .replace(/^(\s*)#{1,6}\s+/gm, '$1')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

export function mensajeErrorChatbot(error: unknown): string {
  if (
    error instanceof Error &&
    (error.message === MSG_CHATBOT_NO_CONFIGURADO ||
      error.message === MSG_MENSAJE_INVALIDO_CHATBOT ||
      error.message === MSG_LIMITE_PETICIONES_CHATBOT ||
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
    mostrarBotonPqrs: true,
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
  const idNormalizado = normalizarUsuarioIdWebhook(usuarioId);
  return idNormalizado ? `${sessionIdBase}:${idNormalizado}` : `${sessionIdBase}:anon`;
}

export interface CallbacksEnvioChatbot {
  limpiarTexto: () => void;
  limpiarAvisoPqrs: () => void;
  agregarMensajes: (nuevos: MensajeChatUI[]) => void;
  setEnviando: (enviando: boolean) => void;
  desplazarAlFinal: () => void;
}

/**
 * Ejecuta el flujo completo de envío de un mensaje desde el widget del chatbot,
 * agregando la burbuja del usuario, consultando la API y anexando la respuesta o el error con acceso a PQRS.
 */
export async function ejecutarEnvioMensajeChatbot(
  texto: string,
  enviando: boolean,
  usuarioId: string | null | undefined,
  enviarFn: (mensaje: string, uid?: string | null) => Promise<RespuestaChatbot>,
  generarId: (prefijo: string) => string,
  callbacks: CallbacksEnvioChatbot,
): Promise<boolean> {
  if (!puedeEnviarMensajeChatbot(texto, enviando)) return false;
  const limpio = texto.trim();

  const mensajeUsuario: MensajeChatUI = {
    id: generarId('usr'),
    emisor: 'usuario',
    texto: limpio,
  };

  callbacks.limpiarTexto();
  callbacks.limpiarAvisoPqrs();
  callbacks.agregarMensajes([mensajeUsuario]);
  callbacks.setEnviando(true);
  callbacks.desplazarAlFinal();

  try {
    const res = await enviarFn(limpio, usuarioId ?? null);
    const nuevosMensajes = construirMensajesRespuestaChatbot(res, generarId);
    callbacks.agregarMensajes(nuevosMensajes);
    return true;
  } catch (error) {
    const mensajeError = construirMensajeErrorChatbot(error, generarId);
    callbacks.agregarMensajes([mensajeError]);
    return false;
  } finally {
    callbacks.setEnviando(false);
    callbacks.desplazarAlFinal();
  }
}

export interface CallbacksAccionPqrsChatbot {
  cerrarModal: () => void;
  navegar: (ruta: '/pqrs/nueva') => void;
  mostrarAvisoEnMensaje: (mensajeId: string) => void;
  desplazarAlFinal: () => void;
}

/**
 * Ejecuta la acción del botón "Ir al módulo de PQRS" dentro del widget:
 * si hay sesión activa cierra el modal y navega a `/pqrs/nueva`; si no, activa el aviso sobre el mensaje pulsado.
 */
export function ejecutarAccionPqrsChatbot(
  estado: string,
  mensajeId: string,
  callbacks: CallbacksAccionPqrsChatbot,
): void {
  const accion = resolverAccionPqrsChatbot(estado);
  if (accion.rutaDestino) {
    callbacks.cerrarModal();
    callbacks.navegar(accion.rutaDestino);
  } else if (accion.mostrarAvisoSinSesion) {
    callbacks.mostrarAvisoEnMensaje(mensajeId);
    callbacks.desplazarAlFinal();
  }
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
