import { formatearHora } from './horario';
import { esPrecioValido, formatearCop } from './precio';
import { UTC_OFFSET_COLOMBIA_MINUTOS } from './tarjeta';

// Textos de la hoja «¿Cancelar el servicio?» (HU29). Funciones puras sobre la cotización que calcula el backend con SU reloj:
// nada aquí usa la hora del teléfono (el tiempo restante y el límite sin costo vienen en la cotización).

export const MSG_TARIFA_POR_DEFINIR = 'valor por definir';

// Mensajes de la hoja (los mismos que usa el backend en sus 409).
export const MSG_COSTO_CAMBIO = 'El costo de cancelar cambió. Revísalo y confirma de nuevo';
export const MSG_SERVICIO_YA_AVANZO = 'El servicio ya avanzó y no se puede cancelar';
export const MSG_NO_ENCONTRADO = 'No encontramos este servicio';

// Códigos 409 del backend en POST /servicios/:id/cancelar.
export const CODIGO_CANCELACION_CAMBIO = 'CANCELACION_CAMBIO';
export const CODIGO_SERVICIO_YA_AVANZO = 'SERVICIO_YA_AVANZO';

// Respuesta de GET /servicios/:id/cancelacion (y la `cotizacion` de un 409 CANCELACION_CAMBIO).
export interface CotizacionCancelacion {
  estadoPermiteCancelar: boolean;
  aplicaCobro: boolean;
  // Nulo mientras la tarifa no esté definida.
  monto: number | null;
  minutosRestantes: number;
  horaVencida: boolean;
  // ISO 8601 en UTC: hasta cuándo se cancela sin costo (solo importa con conductor asignado).
  limiteSinCobro: string;
  conductorAsignado: boolean;
  ahora: string;
}

// Lo que devuelve POST /servicios/:id/cancelar en `cancelacion`.
export interface ResultadoCancelacion {
  aplicoCobro: boolean;
  monto: number | null;
}

const MIN_POR_HORA = 60;
const MIN_POR_DIA = 24 * 60;

function unidad(cantidad: number, texto: string): string {
  return `${cantidad} ${texto}`;
}

// «Faltan 3 h 20 min…», «Faltan 45 min…», «Faltan 2 d 3 h…». Hora vencida: «La hora de recogida ya pasó».
export function textoTiempoRestante(c: Pick<CotizacionCancelacion, 'minutosRestantes' | 'horaVencida'>): string {
  if (c.horaVencida) return 'La hora de recogida ya pasó';
  const m = Number.isFinite(c.minutosRestantes) ? Math.max(0, Math.floor(c.minutosRestantes)) : 0;
  if (m < 1) return 'Falta menos de 1 min para tu servicio';

  const dias = Math.floor(m / MIN_POR_DIA);
  const horas = Math.floor((m % MIN_POR_DIA) / MIN_POR_HORA);
  const minutos = m % MIN_POR_HORA;

  let partes: string[];
  let total: number;
  if (dias > 0) {
    partes = [unidad(dias, 'd'), ...(horas > 0 ? [unidad(horas, 'h')] : [])];
    total = dias;
  } else if (horas > 0) {
    partes = [unidad(horas, 'h'), ...(minutos > 0 ? [unidad(minutos, 'min')] : [])];
    total = horas;
  } else {
    partes = [unidad(minutos, 'min')];
    total = minutos;
  }
  // «Falta» solo si es exactamente una unidad (1 min, 1 h, 1 d); con «1 h 59 min» va en plural.
  return `${total === 1 && partes.length === 1 ? 'Falta' : 'Faltan'} ${partes.join(' ')} para tu servicio`;
}

// Un monto solo se muestra si es un número positivo y finito; si no, «valor por definir» (nunca $ 0 ni NaN).
function montoMostrable(monto: unknown): monto is number {
  return esPrecioValido(monto) && monto > 0;
}

export function textoCosto(c: Pick<CotizacionCancelacion, 'aplicaCobro' | 'monto'>): string {
  if (!c.aplicaCobro) return 'Cancelar ahora no tiene costo';
  if (montoMostrable(c.monto)) return `Cancelar ahora tiene un costo de ${formatearCop(c.monto)} por desplazamiento`;
  return `Se cobrará una tarifa de desplazamiento (${MSG_TARIFA_POR_DEFINIR})`;
}

// «Sin costo hasta las 3:45 p. m.»: solo con conductor asignado y mientras no haya cobro.
export function textoSinCostoHasta(c: Pick<CotizacionCancelacion, 'conductorAsignado' | 'aplicaCobro' | 'limiteSinCobro'>): string | null {
  if (!c.conductorAsignado || c.aplicaCobro) return null;
  const hora = typeof c.limiteSinCobro === 'string' ? formatearHora(c.limiteSinCobro, UTC_OFFSET_COLOMBIA_MINUTOS) : '';
  return hora ? `Sin costo hasta las ${hora}` : null;
}

export function textoResultado(r: ResultadoCancelacion | null | undefined): string {
  if (!r) return 'Servicio cancelado';
  if (!r.aplicoCobro) return 'Servicio cancelado. No tuvo costo';
  if (montoMostrable(r.monto)) return `Servicio cancelado. Se registró un cobro por desplazamiento de ${formatearCop(r.monto)}`;
  return `Servicio cancelado. Se registrará una tarifa de desplazamiento (${MSG_TARIFA_POR_DEFINIR})`;
}

// Lo que se envía al confirmar: SOLO lo que el cliente vio. El cobro lo fija el sistema, nunca el cliente.
export interface LoVisto {
  aplicaCobro: boolean;
  monto: number | null;
}

export function loVisto(c: Pick<CotizacionCancelacion, 'aplicaCobro' | 'monto'>): LoVisto {
  return { aplicaCobro: c.aplicaCobro, monto: montoMostrable(c.monto) ? c.monto : null };
}

// Lo que llega por la red no se da por bueno: solo una cotización completa y bien tipada se pinta.
export function esCotizacion(valor: unknown): valor is CotizacionCancelacion {
  if (typeof valor !== 'object' || valor === null) return false;
  const v = valor as Record<string, unknown>;
  return (
    typeof v.estadoPermiteCancelar === 'boolean' &&
    typeof v.aplicaCobro === 'boolean' &&
    (v.monto === null || (typeof v.monto === 'number' && Number.isFinite(v.monto))) &&
    typeof v.minutosRestantes === 'number' &&
    typeof v.horaVencida === 'boolean' &&
    typeof v.limiteSinCobro === 'string' &&
    typeof v.conductorAsignado === 'boolean' &&
    typeof v.ahora === 'string'
  );
}
