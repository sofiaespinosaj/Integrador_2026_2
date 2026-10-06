// Eliminación de cuenta (HU33): constantes, textos y funciones puras. Ninguna toca la red, guarda nada en disco ni usa
// el reloj del teléfono. Los textos de los bloqueos vienen del servidor (ya en español); aquí solo se decide qué
// pantalla y qué acción corresponde a cada `code`.

// Palabra que la persona escribe para habilitar el botón (RF-03).
export const PALABRA_CONFIRMACION = 'ELIMINAR';

// Estado de la cuenta que entrega /me (design.md §6.1). `desactivada` es de la entrega 2 (revocación).
export type EstadoCuentaApp = 'activa' | 'desactivada' | 'eliminando';

export const CODIGOS_BLOQUEO = ['SERVICIO_EN_CURSO', 'SERVICIOS_SOLICITADOS', 'PAGO_PENDIENTE'] as const;
export type CodigoBloqueo = (typeof CODIGOS_BLOQUEO)[number];

export const AVISO_NO_SE_DESHACE = 'Esta acción no se puede deshacer.';
export const AVISO_PQRS = 'Las PQRS que tengas abiertas no podrán responderse.';
export const TITULO_SE_BORRA = 'Qué se borra';
export const TITULO_SE_CONSERVA = 'Qué se conserva, sin tus datos';

// Lo que se borra depende del rol: el cliente pierde sus vehículos sin servicios; el conductor, su licencia y su ubicación.
export function textosQueSeBorra(rol: string | null): string[] {
  const comunes = [
    'Tu nombre, cédula, teléfono y correo.',
    'Las fotos de tus documentos y de tu rostro.',
    'Tu acceso a la app: no podrás volver a iniciar sesión con esta cuenta.',
  ];
  if (rol === 'conductor') return [...comunes, 'Tu licencia de conducción y los registros de tu ubicación.'];
  if (rol === 'cliente') return [...comunes, 'Tus vehículos que no tienen servicios.'];
  return comunes;
}

export function textosQueSeConserva(rol: string | null): string[] {
  const base = ['El historial de servicios y pagos, sin direcciones ni datos que te identifiquen.'];
  if (rol === 'cliente') return [...base, 'Los vehículos que tienen servicios, sin placa ni datos del propietario.'];
  return base;
}

// Escribir la palabra, sin importar mayúsculas ni espacios al borde (RF-03).
export function confirmacionValida(texto: string): boolean {
  return texto.trim().toLocaleUpperCase('es') === PALABRA_CONFIRMACION;
}

// Aviso del inicio de sesión tras eliminar (RF-05). Si Didit aún no confirmó el borrado de las fotos, NO se afirma que ya
// se borraron (RF-80).
export function mensajeCuentaEliminada(diditPendiente: boolean): string {
  const base = 'Tu cuenta fue eliminada.';
  return diditPendiente
    ? `${base} Pedimos a nuestro proveedor de verificación borrar tus fotos; ese paso puede tardar.`
    : base;
}

export type AccionBloqueo = 'verServicios' | 'ninguna';

export type ErrorEliminacion =
  // 409 de uno de los tres bloqueos: no se borró nada.
  | { tipo: 'bloqueo'; codigo: CodigoBloqueo; mensaje: string; accion: AccionBloqueo }
  // 500 ELIMINACION_FALLIDA: quedó a medias; la misma llamada continúa.
  | { tipo: 'fallida'; mensaje: string }
  // Sin conexión con el servidor: se conserva la sesión y se ofrece reintentar.
  | { tipo: 'sinConexion'; mensaje: string }
  // 503 (estado de la cuenta o migración sin ejecutar): no se pudo intentar.
  | { tipo: 'noDisponible'; mensaje: string }
  // Cualquier otro (403 de administrador, etc.).
  | { tipo: 'otro'; mensaje: string };

function respuestaDe(error: unknown): { status?: unknown; code?: unknown; hayRespuesta: boolean } {
  const respuesta = (error as { response?: { status?: unknown; data?: { code?: unknown } } } | null | undefined)?.response;
  return { status: respuesta?.status, code: respuesta?.data?.code, hayRespuesta: respuesta !== undefined };
}

function esBloqueo(codigo: unknown): codigo is CodigoBloqueo {
  return typeof codigo === 'string' && (CODIGOS_BLOQUEO as readonly string[]).includes(codigo);
}

// Clasifica el error de DELETE /cuenta. `mensajeDe` entrega el texto en español del error (el del servidor o uno de conexión).
export function clasificarError(error: unknown, mensajeDe: (error: unknown) => string): ErrorEliminacion {
  const { status, code, hayRespuesta } = respuestaDe(error);
  const mensaje = mensajeDe(error);
  if (status === 409 && esBloqueo(code)) {
    const accion: AccionBloqueo = code === 'PAGO_PENDIENTE' ? 'ninguna' : 'verServicios';
    return { tipo: 'bloqueo', codigo: code, mensaje, accion };
  }
  if (status === 500 && code === 'ELIMINACION_FALLIDA') return { tipo: 'fallida', mensaje };
  if (status === 503) return { tipo: 'noDisponible', mensaje };
  if (!hayRespuesta) return { tipo: 'sinConexion', mensaje };
  return { tipo: 'otro', mensaje };
}

// «Eliminar definitivamente» pasa a «Reintentar» cuando el intento anterior quedó a medias o no llegó al servidor.
export function textoBotonEliminar(error: ErrorEliminacion | null): string {
  return error && (error.tipo === 'fallida' || error.tipo === 'sinConexion') ? 'Reintentar' : 'Eliminar definitivamente';
}

// ---- Entrega 2: revocar la autorización biométrica, cuenta desactivada y reactivación ----

export const TITULO_REVOCAR_AVISO = 'Revocar la autorización no elimina tu cuenta: la desactiva.';
export const TITULO_REVOCAR_PREGUNTA = '¿Revocar la autorización?';
export const TEXTO_REVOCAR_PREGUNTA =
  'Tu cuenta quedará desactivada y no podrás usar la app hasta reactivarla. Para reactivarla tendrás que autorizar de nuevo y verificar tu identidad.';

// Lo que pasa al revocar. No se afirma que Didit ya borró sus copias: se le pide y puede tardar (RF-80).
export const TEXTOS_REVOCAR = [
  'Borramos de nuestros sistemas las fotos y los datos de tu verificación de identidad, y pedimos a nuestro proveedor de verificación que borre los suyos (ese paso puede tardar).',
  'Tu cuenta queda desactivada: no podrás pedir servicios ni usar la app hasta reactivarla.',
  'Para reactivarla tendrás que autorizar de nuevo el tratamiento de tus datos biométricos y verificar otra vez tu identidad.',
  'Tu historial de servicios se conserva.',
  'Si prefieres eliminar tu cuenta por completo, usa «Eliminar mi cuenta».',
];

export const TITULO_DESACTIVADA = 'Tu cuenta está desactivada';
export const SUBTITULO_DESACTIVADA = 'Revocaste la autorización de tus datos biométricos';
export const TEXTO_DESACTIVADA =
  'Mientras esté desactivada no puedes pedir servicios ni usar la app. Para reactivarla: primero autoriza de nuevo el tratamiento de tus datos biométricos y después verifica tu identidad.';
export const ETIQUETA_REAUTORIZAR = 'Autorizo de nuevo el tratamiento de mis datos biométricos para verificar mi identidad y mi mayoría de edad.';
export const TEXTO_PASO_VERIFICAR = 'Listo, autorizaste de nuevo. Ahora verifica tu identidad para reactivar tu cuenta.';

// «Autorizar y continuar» solo con la casilla marcada y con la versión del documento cargada.
export function puedeAutorizar(marcada: boolean, versionVista: string | null): boolean {
  return marcada && versionVista !== null;
}
