// Lo que el cliente pide al crear un servicio (HU06 / HUM4). Es todo lo que viaja: nunca precio, estado,
// cliente, conductor, lavadero ni dirección de entrega.
export interface SolicitudNuevoServicio {
  id: string;
  tipoLavadoId: string;
  vehiculoId: string;
  direccion: string;
  latitud: number;
  longitud: number;
  // Instante UTC en ISO 8601 con «Z».
  fechaHoraRecogida: string;
  indicacionesAcceso?: string;
  notas?: string;
  lavaderoId?: string;
}

// Lo que el repositorio inserta. No lleva precio: lo fija el trigger servicios_precio de la base.
// La entrega es igual a la recogida (decisión provisional): el repositorio la copia.
export interface DatosNuevoServicio {
  id: string;
  clienteId: string;
  vehiculoId: string;
  tipoLavadoId: string;
  fechaHoraRecogida: string;
  direccion: string;
  latitud: number;
  longitud: number;
  indicacionesAcceso: string | null;
  notas: string | null;
  lavaderoId?: string;
}

// Respuesta de POST /servicios: solo datos del propio cliente.
export interface ServicioCreado {
  id: string;
  estado: string;
  estadoPago?: 'pendiente' | 'pagado' | 'fallido' | 'reembolsado';
  tipoLavado: { id: string; nombre: string };
  // Precio que dejó el trigger al insertar (número, no texto).
  precio: number;
  vehiculoId: string;
  direccion: string;
  latitud: number;
  longitud: number;
  // ISO 8601 en UTC.
  fechaHoraRecogida: string;
  indicacionesAcceso: string | null;
  notas?: string | null;
  creadoAt: string;
}

// Un servicio ya guardado, con el cliente al que pertenece (para la regla de idempotencia).
export interface ServicioGuardado extends ServicioCreado {
  clienteId: string;
}

export interface ClienteDelUsuario {
  id: string;
  identidadVerificada: boolean;
}

// Qué acciones permite el servidor sobre un servicio, calculadas con SU reloj (la app no decide con la
// hora del celular). El motivo es un texto en español, o nulo si se permite.
export interface AccionesServicio {
  puedeEditar: boolean;
  motivoNoEditar: string | null;
  puedeCancelar: boolean;
  motivoNoCancelar: string | null;
}

// Respuesta de GET /servicios y GET /servicios/:id (y de PATCH y cancelar). Sin coordenadas, cliente,
// conductor ni lavadero: solo lo que muestran la tarjeta y el detalle.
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
  notas: string | null;
  creadoAt: string;
  acciones: AccionesServicio;
}

// Lo que entrega el repositorio: el detalle sin las acciones (las calcula el caso de uso con el reloj)
// y con el cliente al que pertenece.
export type ServicioDetalleGuardado = Omit<ServicioDetalle, 'acciones'> & { clienteId: string };

export type FiltroServicios = 'activos' | 'historial';

// Lo que el cliente puede cambiar de un servicio en estado «solicitado» (PATCH /servicios/:id). Nunca
// precio, estado, vehículo, tipo de lavado ni cliente. La dirección y las coordenadas van juntas.
export interface CambiosServicio {
  direccion?: string;
  latitud?: number;
  longitud?: number;
  // Instante UTC en ISO 8601 con «Z».
  fechaHoraRecogida?: string;
  // Texto vacío o nulo = borrar las indicaciones.
  indicacionesAcceso?: string | null;
  notas?: string | null;
}

// Lo que el repositorio actualiza al editar (UPDATE atómico). Los cambios ya vienen validados y las
// indicaciones vacías ya son nulas. `limiteEdicion` es la hora de recogida más cercana que aún permite
// editar (ahora + el plazo): va en el WHERE para que el plazo y el estado se comprueben en el mismo UPDATE.
export interface DatosActualizacion {
  id: string;
  clienteId: string;
  limiteEdicion: Date;
  cambios: CambiosServicio;
}
