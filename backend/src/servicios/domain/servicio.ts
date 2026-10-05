// Lo que el cliente pide al crear un servicio (HU06). Es todo lo que viaja: nunca precio, estado,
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
}

// Respuesta de POST /servicios: solo datos del propio cliente.
export interface ServicioCreado {
  id: string;
  estado: string;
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
