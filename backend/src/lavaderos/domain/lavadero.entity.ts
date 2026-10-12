export type EstadoLavadero = 'activo' | 'inactivo';

export interface Lavadero {
  id: string;
  nombre: string;
  direccion: string | null;
  latitud: number | null;
  longitud: number | null;
  telefono: string | null;
  horarios: string | null;
  estado: EstadoLavadero;
  createdAt: Date;
}
