import { esPoliticaPendiente } from './politica-servicio';
import type { DatosSolicitud } from './solicitud';
import type { SeleccionLavado } from './tipos';
import { normalizarDireccion, normalizarIndicaciones, normalizarNotas } from './validaciones';

// Identificador de la solicitud (HU06, RF-27). Es el `id` del servicio: si la respuesta se pierde y se reenvía
// con el mismo id, el backend devuelve el mismo servicio en vez de crear otro. Por eso el id solo debe
// reutilizarse mientras la solicitud sea exactamente la misma.

export interface IdSolicitud {
  id: string;
  // Huella de la solicitud con la que se generó el id.
  huella: string;
}

type CamposSeleccion = Pick<SeleccionLavado, 'tipoLavadoId' | 'vehiculoId'>;

// Cadena determinista con TODOS los campos que viajan al backend, normalizados como los normaliza el
// backend (dirección sin espacios sobrantes; indicaciones vacías = ausentes). Si cualquiera cambia, cambia.
export function huellaSolicitud(datos: DatosSolicitud, seleccion: CamposSeleccion): string {
  return JSON.stringify([
    seleccion.tipoLavadoId,
    seleccion.vehiculoId,
    normalizarDireccion(datos.direccion),
    datos.coordenadas?.latitud ?? null,
    datos.coordenadas?.longitud ?? null,
    datos.fechaHoraRecogida,
    normalizarIndicaciones(datos.indicaciones) ?? null,
    normalizarNotas(datos.notas ?? '') ?? null,
  ]);
}

// Reutiliza el id solo si la solicitud no cambió desde que se generó; si cambió cualquier dato (o la
// selección), o no había id, genera uno nuevo.
export function resolverIdSolicitud(
  previo: IdSolicitud | null,
  huellaActual: string,
  generarId: () => string,
): IdSolicitud {
  if (previo && previo.huella === huellaActual) return previo;
  return { id: generarId(), huella: huellaActual };
}

// ¿Se puede reutilizar el id tras este error? Solo cuando no se sabe si el servidor llegó a crear el servicio:
// sin respuesta (sin red, tiempo agotado) o error 5xx. Un rechazo 4xx garantiza que no se creó nada, así que
// el id se renueva (incluido el 409 de un id ajeno).
// Excepción (HU28): el 403 de «política de servicio pendiente» lo da el guard ANTES de mirar el id, así que NO dice
// que el intento anterior no se haya creado (la respuesta pudo perderse y la política cambiar después): el id se
// conserva, para que tras aceptar el reintento devuelva el mismo servicio (200) y no cree otro.
export function debeReutilizarId(error: unknown): boolean {
  if (esPoliticaPendiente(error)) return true;
  const respuesta = (error as { response?: { status?: number } } | null)?.response;
  if (!respuesta || typeof respuesta.status !== 'number') return true;
  return respuesta.status >= 500;
}

// Actualiza el id tras un intento de envío que falló: lo conserva si el resultado fue incierto (red, 5xx)
// y lo descarta si el servidor lo rechazó (4xx), para que el siguiente intento use otro id.
export function idTrasError(previo: IdSolicitud | null, error: unknown): IdSolicitud | null {
  if (!previo) return null;
  return debeReutilizarId(error) ? previo : null;
}
