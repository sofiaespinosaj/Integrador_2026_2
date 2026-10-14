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
  fotoUrl: string | null;
  visibleEnCatalogo: boolean;
  createdAt: Date;
}

export interface TipoLavadoEstablecimiento {
  id: string;
  nombre: string;
  descripcion: string;
  precioBase: number;
  duracionMinutos: number;
  lavaderoId: string;
}
