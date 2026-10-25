import { MOTIVO_MAX, MOTIVO_MIN, NOMBRES_ESTADO, type EstadoServicio } from './matriz-transiciones.js';

// Mensajes en español del motor de transición (HU09). Los comparten el caso de uso y el gateway de Supabase.
export const MSG_SIN_PERMISO = 'No tienes permiso para esta acción';
export const MSG_SERVICIO_NO_ENCONTRADO = 'No encontramos este servicio';
export const MSG_ESTADO_CAMBIO = 'El servicio cambió de estado; vuelve a cargarlo';
export const MSG_MOTIVO_OBLIGATORIO = `Escribe el motivo (mínimo ${MOTIVO_MIN} caracteres)`;
export const MSG_MOTIVO_LARGO = `El motivo no puede pasar de ${MOTIVO_MAX} caracteres`;
export const MSG_SOLICITUD_INVALIDA = 'La solicitud no es válida';
export const MSG_FALTA_CONDUCTOR = 'Elige el conductor que atenderá el servicio';
export const MSG_CONDUCTOR_SOLO_AL_ASIGNAR = 'El conductor solo se indica al asignar';
export const MSG_NO_SE_PUDO_CAMBIAR = 'No se pudo cambiar el estado';
// HU15: el conductor no lleva el vehículo al lavadero sin un reporte de estado inicial aceptado por el cliente (ES424 de la base y la precondición).
export const MSG_REPORTE_NO_ACEPTADO = 'Falta que el cliente acepte el reporte de estado inicial';
// HU18: el conductor no entrega el vehículo sin la inspección final cerrada (ES425 de la base y la precondición).
export const MSG_INSPECCION_FINAL_NO_CERRADA = 'Falta cerrar la inspección final del vehículo';
// HU19: el conductor no entrega el vehículo sin el reporte comparativo validado por el cliente o resuelto por administración (ES426 de la base y la precondición).
export const MSG_REPORTE_COMPARATIVO_NO_VALIDADO = 'Falta que el cliente valide el reporte comparativo o que administración lo resuelva';

// Por el `hint` que devuelve la base en ES423.
export const MSG_CONDUCTOR: Record<string, string> = {
  conductor_no_existe: 'No encontramos al conductor',
  conductor_no_verificado: 'El conductor no está verificado',
  conductor_no_disponible: 'El conductor no está disponible',
  conductor_cuenta_no_activa: 'La cuenta del conductor no está activa',
};

const nombre = (estado: string) => NOMBRES_ESTADO[estado as EstadoServicio] ?? estado;

export function mensajeTransicionNoPermitida(origen: string, destino: string): string {
  return `No se puede pasar de «${nombre(origen)}» a «${nombre(destino)}»`;
}
