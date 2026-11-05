// Qué se puede hacer con un servicio, calculado por el backend con SU reloj. La app solo muestra o esconde
// botones y alertas con esto: nunca decide con la hora del teléfono. El motivo es un texto en español, o nulo.
export interface Acciones {
  puedeEditar: boolean;
  motivoNoEditar: string | null;
  puedeCancelar: boolean;
  motivoNoCancelar: string | null;
}

// Respuesta de GET /servicios, GET /servicios/:id, PATCH /servicios/:id y POST /servicios/:id/cancelar.
// Sin coordenadas, cliente, conductor ni lavadero.
export interface ServicioDetalle {
  id: string;
  estado: string;
  estadoPago?: 'pendiente' | 'pagado' | 'fallido' | 'reembolsado';
  tipoLavado: { id: string; nombre: string };
  precio: number;
  vehiculo: { id: string; placa: string; marca: string; linea: string };
  direccion: string;
  // ISO 8601 en UTC.
  fechaHoraRecogida: string;
  indicacionesAcceso: string | null;
  notas?: string | null;
  creadoAt: string;
  acciones: Acciones;
}

export type FiltroServicios = 'activos' | 'historial';

// Tope de la lista que devuelve el backend (reglas-solicitud.ts): si el historial trae tantos, puede haber más.
export const TOPE_LISTA_SERVICIOS = 50;

// Cuerpo de PATCH /servicios/:id: solo lo que cambió. La dirección y sus coordenadas van juntas o no van.
// Nunca precio, estado, vehículo ni tipo de lavado. Un texto vacío en las indicaciones las borra.
export interface CambiosServicioReq {
  direccion?: string;
  latitud?: number;
  longitud?: number;
  fechaHoraRecogida?: string;
  indicacionesAcceso?: string;
  notas?: string;
}
