// Códigos que acompañan a dos errores de la HU28 para que la app los distinga de otros con el mismo estado HTTP.
// Solo estos dos errores llevan `code`; el resto de los errores de la API conserva { statusCode, message }.

// 403: el cliente no aceptó la versión vigente de la política de servicio (POST /servicios).
export const CODIGO_POLITICA_SERVICIO_PENDIENTE = 'POLITICA_SERVICIO_PENDIENTE';

// 409: la versión que el cliente mostró al aceptar ya no es la vigente (POST /aceptaciones con `version`).
export const CODIGO_VERSION_NO_VIGENTE = 'VERSION_NO_VIGENTE';

// 403 (HU45): el cliente no aceptó la versión vigente del aviso del chat (enviar, leer el historial o marcar leído).
export const CODIGO_AVISO_CHAT_PENDIENTE = 'AVISO_CHAT_PENDIENTE';
