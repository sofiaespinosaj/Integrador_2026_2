// Códigos que acompañan a los errores de la HU33 para que la app los distinga de otros con el mismo estado HTTP
// (el filtro de errores compartido ya deja pasar un `code` opcional, HU28). Los demás errores no cambian.

// 409: la persona no puede eliminar (ni revocar) su cuenta ahora. Evaluados en este orden; el primero que aplique responde.
export const CODIGOS_BLOQUEO = ['SERVICIO_EN_CURSO', 'SERVICIOS_SOLICITADOS', 'PAGO_PENDIENTE'] as const;
export type CodigoBloqueo = (typeof CODIGOS_BLOQUEO)[number];

export const CODIGO_ELIMINACION_EN_CURSO = 'ELIMINACION_EN_CURSO';
export const CODIGO_ELIMINACION_FALLIDA = 'ELIMINACION_FALLIDA';
export const CODIGO_ELIMINACION_NO_DISPONIBLE = 'ELIMINACION_NO_DISPONIBLE';
export const CODIGO_CUENTA_DESACTIVADA = 'CUENTA_DESACTIVADA';
export const CODIGO_REACEPTACION_PENDIENTE = 'REACEPTACION_BIOMETRICA_PENDIENTE';
export const CODIGO_REACTIVACION_INCOMPLETA = 'REACTIVACION_INCOMPLETA';
export const CODIGO_ESTADO_CUENTA_NO_DISPONIBLE = 'ESTADO_CUENTA_NO_DISPONIBLE';

export type CodigoCuenta =
  | CodigoBloqueo
  | typeof CODIGO_ELIMINACION_EN_CURSO
  | typeof CODIGO_ELIMINACION_FALLIDA
  | typeof CODIGO_ELIMINACION_NO_DISPONIBLE
  | typeof CODIGO_CUENTA_DESACTIVADA
  | typeof CODIGO_REACEPTACION_PENDIENTE
  | typeof CODIGO_REACTIVACION_INCOMPLETA
  | typeof CODIGO_ESTADO_CUENTA_NO_DISPONIBLE;

// Mensajes en español. HU29: se puede cancelar en «solicitado», «conductor_asignado» y «en_camino_recogida» (sin bloqueo por
// plazo: con conductor asignado y poco tiempo cobra la tarifa, pero se puede). Por eso SERVICIO_EN_CURSO dice que se puede
// cancelar mientras el conductor no haya llegado por el vehículo y SERVICIOS_SOLICITADOS pide cancelarlos sin más condiciones.
// El conductor no cancela servicios: para él, SERVICIO_EN_CURSO usa el texto de `mensajeBloqueo` (sin invitar a cancelar).
export const MENSAJES: Record<CodigoCuenta, string> = {
  SERVICIO_EN_CURSO:
    'Tienes un servicio en curso. Si el conductor aún no llegó por tu vehículo, puedes cancelarlo; si no, podrás continuar cuando termine',
  SERVICIOS_SOLICITADOS: 'Cancela tus servicios solicitados antes de continuar',
  PAGO_PENDIENTE: 'Tienes un pago pendiente. Págalo antes de continuar',
  ELIMINACION_EN_CURSO: 'Tu eliminación quedó a medias. Termínala para continuar',
  ELIMINACION_FALLIDA: 'No pudimos terminar de eliminar tu cuenta. Intenta de nuevo',
  ELIMINACION_NO_DISPONIBLE: 'La eliminación de cuentas aún no está disponible',
  CUENTA_DESACTIVADA: 'Tu cuenta está desactivada. Reactívala o elimínala',
  REACEPTACION_BIOMETRICA_PENDIENTE: 'Acepta de nuevo la autorización biométrica para continuar',
  REACTIVACION_INCOMPLETA: 'Verifica tu identidad para reactivar tu cuenta',
  ESTADO_CUENTA_NO_DISPONIBLE: 'Servicio no disponible. Intenta de nuevo en unos minutos',
};

export const MENSAJE_SERVICIO_EN_CURSO_CONDUCTOR = 'Tienes un servicio en curso. Podrás continuar cuando termine';

// Texto de un bloqueo según el rol de quien lo recibe. Solo SERVICIO_EN_CURSO cambia: el conductor no puede cancelar.
export function mensajeBloqueo(codigo: CodigoBloqueo, rol: string | null | undefined): string {
  return codigo === 'SERVICIO_EN_CURSO' && rol === 'conductor' ? MENSAJE_SERVICIO_EN_CURSO_CONDUCTOR : MENSAJES[codigo];
}

export const MSG_ADMIN_NO_ELIMINA = 'Un administrador no puede eliminar su cuenta desde la app';
export const MSG_SESION_EXPIRADA = 'Tu sesión expiró. Inicia sesión de nuevo';

export function esCodigoBloqueo(valor: unknown): valor is CodigoBloqueo {
  return typeof valor === 'string' && (CODIGOS_BLOQUEO as readonly string[]).includes(valor);
}
