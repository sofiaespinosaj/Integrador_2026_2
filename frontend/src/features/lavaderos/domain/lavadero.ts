export type EstadoLavadero = 'activo' | 'inactivo';

export interface LavaderoSalida {
  id: string;
  nombre: string;
  direccion: string | null;
  telefono: string | null;
  horarios: string | null;
  estado: EstadoLavadero;
}

export interface AsignarLavaderoRequest {
  lavaderoId?: string;
  latitud?: number;
  longitud?: number;
}
