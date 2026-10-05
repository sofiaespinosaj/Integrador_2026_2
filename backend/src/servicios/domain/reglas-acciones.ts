import { REGLAS_SOLICITUD } from './reglas-solicitud.js';

// Qué se puede hacer con un servicio ya creado (HU06, ampliación): editar y cancelar. Cada regla vive en
// UNA función pura con «ahora» como argumento; la lista, el detalle y las rutas PATCH y cancelar las usan,
// y la app solo muestra lo que de aquí sale. La HU29 cambia `evaluarCancelacion` (cobro de la tarifa en
// lugar de bloqueo) sin tocar pantallas.
//
// ⚠ El plazo (2 h) y la solicitud vencida son valores provisionales pendientes de Credilondon (README).

export const MSG_NO_EDITABLE = 'Este servicio ya no se puede editar';
export const MSG_NO_CANCELABLE_ESTADO = 'Este servicio ya no se puede cancelar desde la app';
export const MSG_NO_CANCELABLE_PLAZO =
  'No es posible cancelar sin penalización o cargo según la política del servicio';

export type Decision = { permitido: true; motivo: null } | { permitido: false; motivo: string };

export interface ServicioParaAcciones {
  estado: string;
  // Instante UTC en ISO 8601.
  fechaHoraRecogida: string;
}

const MS_POR_MINUTO = 60_000;
const PLAZO_MS = REGLAS_SOLICITUD.plazoMinimoMinutos * MS_POR_MINUTO;

const PERMITIDO: Decision = { permitido: true, motivo: null };
const bloqueado = (motivo: string): Decision => ({ permitido: false, motivo });

// Hora de recogida más cercana que todavía permite editar: ahora + el plazo. También la usa el WHERE del
// UPDATE de editar, para que haya una sola fuente.
export function limiteEdicion(ahora: Date): Date {
  return new Date(ahora.getTime() + PLAZO_MS);
}

// Editar: solo en «solicitado» y con 2 h o más (inclusive) hasta la recogida ACTUAL. Así no se puede
// eludir la regla de cancelación moviendo la hora y cancelando después.
export function evaluarEdicion(servicio: ServicioParaAcciones, ahora: Date): Decision {
  const recogida = new Date(servicio.fechaHoraRecogida).getTime();
  if (servicio.estado !== 'solicitado' || !Number.isFinite(recogida)) return bloqueado(MSG_NO_EDITABLE);
  if (recogida < limiteEdicion(ahora).getTime()) return bloqueado(MSG_NO_EDITABLE);
  return PERMITIDO;
}

// Cancelar: solo en «solicitado». Con 2 h o más, sí. Entre ahora y 2 h antes, no (alerta de cargo). Con la
// hora ya vencida, sí y sin cobro: nunca hubo servicio y así no queda ocupando uno de los cupos.
export function evaluarCancelacion(servicio: ServicioParaAcciones, ahora: Date): Decision {
  const recogida = new Date(servicio.fechaHoraRecogida).getTime();
  if (servicio.estado !== 'solicitado' || !Number.isFinite(recogida)) return bloqueado(MSG_NO_CANCELABLE_ESTADO);
  const faltan = recogida - ahora.getTime();
  if (faltan >= PLAZO_MS) return PERMITIDO;
  if (faltan >= 0) return bloqueado(MSG_NO_CANCELABLE_PLAZO);
  return PERMITIDO;
}
