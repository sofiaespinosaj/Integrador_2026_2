import { isAxiosError } from 'axios';
import { esCotizacion, type CotizacionCancelacion } from '../domain/cancelacion';

// Código HTTP de la respuesta del servidor, o null si no hubo respuesta (sin conexión, tiempo agotado) o el
// error no viene de una petición. Así las pantallas distinguen un 404 o un 409 de un fallo de red.
export function estadoHttp(error: unknown): number | null {
  return isAxiosError(error) && error.response ? error.response.status : null;
}

// `code` de texto del cuerpo del error (los 409 de la cancelación lo traen), o null.
export function codigoHttp(error: unknown): string | null {
  if (!isAxiosError(error)) return null;
  const data: unknown = error.response?.data;
  if (typeof data !== 'object' || data === null) return null;
  const code = (data as { code?: unknown }).code;
  return typeof code === 'string' ? code : null;
}

// Cotización nueva que acompaña a un 409 CANCELACION_CAMBIO; null si falta o no es válida.
export function cotizacionDeError(error: unknown): CotizacionCancelacion | null {
  if (!isAxiosError(error)) return null;
  const data: unknown = error.response?.data;
  if (typeof data !== 'object' || data === null) return null;
  const cotizacion = (data as { cotizacion?: unknown }).cotizacion;
  return esCotizacion(cotizacion) ? cotizacion : null;
}
