// Aviso de privacidad y términos de uso del chat (HU45): lo que el chat pide al cliente antes de su primer mensaje.
// Funciones puras: ninguna toca la red, ni guarda nada en el teléfono, ni usa el reloj.

// Nombre del documento (el del archivo `legal/aviso-chat.md`, contrato de la HU32). El texto se pide al servidor.
export const SLUG_AVISO_CHAT = 'aviso-chat';
export const TIPO_AVISO_CHAT = 'chat' as const;

// Códigos del backend: el 403 del chat sin aviso aceptado y el 409 de POST /aceptaciones con una versión vieja.
export const CODIGO_AVISO_CHAT_PENDIENTE = 'AVISO_CHAT_PENDIENTE';
const CODIGO_VERSION_NO_VIGENTE = 'VERSION_NO_VIGENTE';

export const TITULO_AVISO_CHAT = 'Aviso de Privacidad y Términos de Uso del Chat';
export const BOTON_ACEPTAR = 'Aceptar y continuar';
export const BOTON_GUARDANDO = 'Guardando…';
export const BOTON_SALIR = 'Ahora no';

export const MSG_ERROR_ACEPTAR = 'No pudimos guardar tu aceptación. Inténtalo de nuevo';
export const MSG_VERSION_NUEVA = 'El aviso se actualizó. Léelo y acéptalo para continuar';

export type FaseAviso = 'cargando' | 'error' | 'listo' | 'aceptando';

function respuestaDe(error: unknown): { status?: unknown; code?: unknown } {
  const respuesta = (error as { response?: { status?: unknown; data?: { code?: unknown } } } | null | undefined)?.response;
  return { status: respuesta?.status, code: respuesta?.data?.code };
}

// 403 del chat (enviar, historial o «leído»): el cliente no aceptó la versión vigente del aviso.
export function esAvisoChatPendiente(error: unknown): boolean {
  const { status, code } = respuestaDe(error);
  return status === 403 && code === CODIGO_AVISO_CHAT_PENDIENTE;
}

// 409 de POST /aceptaciones: la versión que se mostró ya no es la vigente.
export function esVersionNoVigenteChat(error: unknown): boolean {
  const { status, code } = respuestaDe(error);
  return status === 409 && code === CODIGO_VERSION_NO_VIGENTE;
}

// «Aceptar y continuar» solo se puede con el texto cargado y sin otra aceptación en curso.
export function puedeAceptarAviso(fase: FaseAviso): boolean {
  return fase === 'listo';
}
