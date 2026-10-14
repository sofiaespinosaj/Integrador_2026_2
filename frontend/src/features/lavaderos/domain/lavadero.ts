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
}

export interface TipoLavadoLavadero {
  id: string;
  nombre: string;
  descripcion: string;
  precioBase: number;
  duracionMinutos: number;
  lavaderoId: string;
}

export interface AsignarLavaderoRequest {
  lavaderoId?: string;
  latitud?: number;
  longitud?: number;
}
