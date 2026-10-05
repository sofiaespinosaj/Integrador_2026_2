import type { CambiosServicioReq, ServicioDetalle } from './detalle';
import type { Coordenadas } from './solicitud';
import { normalizarDireccion, normalizarIndicaciones, validarDireccion, validarIndicaciones } from './validaciones';

// Lo que la persona tiene escrito en la pantalla de editar. La hora nueva ya viene validada con la hora del
// SERVIDOR (`ahoraUtc` de /servicios/reglas); aquí no se usa el reloj del teléfono.
export interface FormularioEdicion {
  direccion: string;
  indicaciones: string;
  // Lectura de «Usar mi ubicación actual» hecha en esta pantalla (null si no se pidió).
  coordenadas: Coordenadas | null;
  // Instante UTC elegido en el selector, o null si se mantiene la hora actual.
  nuevaHora: string | null;
}

export interface ResultadoEdicion {
  // Solo lo que cambió (el cuerpo del PATCH). Nunca precio, estado, vehículo ni tipo de lavado.
  cambios: CambiosServicioReq;
  hayCambios: boolean;
  // La dirección escrita es distinta de la actual (la pantalla muestra entonces el bloque de la ubicación).
  direccionCambio: boolean;
  errorDireccion: string | null;
  errorIndicaciones: string | null;
  // La dirección cambió y todavía no se pidió la ubicación: la dirección y sus coordenadas viajan juntas o no viajan.
  faltaUbicacion: boolean;
  // «Guardar» solo se activa con al menos un cambio válido.
  puedeGuardar: boolean;
}

// Compara lo escrito con el servicio actual y arma el cuerpo del PATCH. Es una edición (PATCH), no una creación:
// no usa la huella ni el UUID de idempotencia de crear.
export function evaluarFormularioEdicion(servicio: ServicioDetalle, form: FormularioEdicion): ResultadoEdicion {
  const cambios: CambiosServicioReq = {};

  const direccionCambio = normalizarDireccion(form.direccion) !== servicio.direccion;
  const errorDireccion = direccionCambio ? validarDireccion(form.direccion) : null;
  const faltaUbicacion = direccionCambio && errorDireccion === null && form.coordenadas === null;
  if (direccionCambio && errorDireccion === null && form.coordenadas !== null) {
    cambios.direccion = normalizarDireccion(form.direccion);
    cambios.latitud = form.coordenadas.latitud;
    cambios.longitud = form.coordenadas.longitud;
  }

  const indicacionesNuevas = normalizarIndicaciones(form.indicaciones) ?? '';
  const indicacionesCambio = indicacionesNuevas !== (servicio.indicacionesAcceso ?? '');
  const errorIndicaciones = indicacionesCambio ? validarIndicaciones(form.indicaciones) : null;
  // Un texto vacío borra las indicaciones.
  if (indicacionesCambio && errorIndicaciones === null) cambios.indicacionesAcceso = indicacionesNuevas;

  const horaCambio = form.nuevaHora !== null && form.nuevaHora !== servicio.fechaHoraRecogida;
  if (horaCambio) cambios.fechaHoraRecogida = form.nuevaHora as string;

  const hayCambios = direccionCambio || indicacionesCambio || horaCambio;
  return {
    cambios,
    hayCambios,
    direccionCambio,
    errorDireccion,
    errorIndicaciones,
    faltaUbicacion,
    puedeGuardar: hayCambios && errorDireccion === null && errorIndicaciones === null && !faltaUbicacion,
  };
}
