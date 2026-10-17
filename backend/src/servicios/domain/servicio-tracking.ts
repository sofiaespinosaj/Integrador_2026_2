// HU12 — Información geográfica y de seguimiento en tiempo real del servicio.

export interface CoordenadaPunto {
  direccion: string;
  latitud: number;
  longitud: number;
}

export interface LavaderoTracking {
  id: string;
  nombre: string;
  direccion: string | null;
  latitud: number | null;
  longitud: number | null;
}

export interface ConductorTracking {
  id: string;
  nombre: string;
  apellido: string;
  telefono: string | null;
  vehiculo: {
    placa: string;
    marca: string;
    linea: string;
  } | null;
}

export interface UltimaUbicacionConductor {
  latitud: number;
  longitud: number;
  fechaHora: string;
}

export interface ServicioTracking {
  servicioId: string;
  estado: string;
  recogida: CoordenadaPunto;
  entrega: CoordenadaPunto;
  indicacionesAcceso: string | null;
  lavadero: LavaderoTracking | null;
  conductor: ConductorTracking | null;
  ultimaUbicacionConductor: UltimaUbicacionConductor | null;
}
