export type EstadoLavadero = 'activo' | 'inactivo';

export interface LavaderoSalida {
  id: string;
  nombre: string;
  direccion: string | null;
  latitud?: number | null;
  longitud?: number | null;
  telefono: string | null;
  horarios: string | null;
  estado: EstadoLavadero;
  fotoUrl?: string | null;
  visibleEnCatalogo?: boolean;
  nit?: string | null;
  usuarioId?: string | null;
}

export interface TipoLavadoLavadero {
  id: string;
  nombre: string;
  descripcion: string;
  precioBase: number;
  duracionMinutos: number;
  lavaderoId: string;
  activo?: boolean;
}

export interface AsignarLavaderoRequest {
  lavaderoId?: string;
  latitud?: number;
  longitud?: number;
}

export interface CrearLavaderoInput {
  nombre: string;
  nit: string;
  telefono: string;
  horarios: string;
  direccion: string;
  latitud: number;
  longitud: number;
  fotoUrl?: string | null;
}

export interface CrearTipoLavadoInput {
  nombre: string;
  descripcion: string;
  precioBase: number;
  duracionMinutos: number;
  activo?: boolean;
}

export interface ActualizarEstadoLavaderoInput {
  estado: EstadoLavadero;
  visibleEnCatalogo: boolean;
}

export interface ActualizarLavaderoInput {
  nombre?: string;
  nit?: string;
  telefono?: string;
  horarios?: string;
  direccion?: string;
  latitud?: number;
  longitud?: number;
  fotoUrl?: string | null;
  estado?: EstadoLavadero;
  visibleEnCatalogo?: boolean;
}

export interface ActualizarTipoLavadoInput {
  nombre?: string;
  descripcion?: string;
  precioBase?: number;
  duracionMinutos?: number;
  activo?: boolean;
}

export interface GananciaLavaderoDetalle {
  porcentaje: number;
  monto: number;
  estadoPago: 'pendiente' | 'liquidado' | string;
}

export interface ServicioOperativoLavadero {
  id: string;
  placaVehiculo: string;
  vehiculo?: {
    placa: string;
    marca?: string;
    linea?: string;
  };
  fechaHora: string;
  tipoLavado: {
    id: string;
    nombre: string;
  };
  estado: string;
  precio: number;
  gananciaLavadero?: GananciaLavaderoDetalle;
}
