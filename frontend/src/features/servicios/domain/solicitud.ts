// Reglas que entrega GET /servicios/reglas junto con la hora del servidor (UTC). El backend es la única fuente:
// la app arma las franjas con esto y no con el reloj del celular.
export interface ReglasSolicitud {
  ahoraUtc: string;
  zonaHoraria: string;
  utcOffsetMinutos: number;
  plazoMinimoMinutos: number;
  horizonteDias: number;
  franjaMinutos: number;
  // 0 = domingo … 6 = sábado, en hora de Colombia.
  diasHabiles: number[];
  horario: { desde: string; hasta: string };
  maxActivas: number;
  direccion: { min: number; max: number };
  indicacionesMax: number;
  notasMax?: number;
}

export interface Coordenadas {
  latitud: number;
  longitud: number;
}

// Lo que la persona va escribiendo en los pasos de la solicitud. Vive solo en memoria (nunca en disco).
export interface DatosSolicitud {
  direccion: string;
  indicaciones: string;
  notas: string;
  // Una sola lectura de la ubicación, tomada cuando la persona lo pide.
  coordenadas: Coordenadas | null;
  // Instante UTC en ISO 8601 con «Z».
  fechaHoraRecogida: string | null;
}

export const DATOS_SOLICITUD_VACIOS: DatosSolicitud = {
  direccion: '',
  indicaciones: '',
  notas: '',
  coordenadas: null,
  fechaHoraRecogida: null,
};

// Cuerpo de POST /servicios. Es todo lo que viaja: nunca precio, estado, cliente ni dirección de entrega.
export interface CrearServicioReq {
  id: string;
  tipoLavadoId: string;
  vehiculoId: string;
  direccion: string;
  latitud: number;
  longitud: number;
  fechaHoraRecogida: string;
  indicacionesAcceso?: string;
  notas?: string;
  lavaderoId?: string;
}

// Respuesta de POST /servicios (201 al crear, 200 en el reintento idempotente).
export interface ServicioCreado {
  id: string;
  estado: string;
  estadoPago?: 'pendiente' | 'pagado' | 'fallido' | 'reembolsado';
  tipoLavado: { id: string; nombre: string };
  precio: number;
  vehiculoId: string;
  direccion: string;
  latitud: number;
  longitud: number;
  fechaHoraRecogida: string;
  indicacionesAcceso: string | null;
  notas?: string | null;
  creadoAt: string;
}
