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
  usuarioId?: string | null;
  nit?: string | null;
  createdAt: Date;
}

export interface TipoLavadoEstablecimiento {
  id: string;
  nombre: string;
  descripcion: string;
  precioBase: number;
  duracionMinutos: number;
  lavaderoId: string;
  activo?: boolean;
}

export interface ServicioLavaderoOperativo {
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
  gananciaLavadero?: {
    porcentaje: number;
    monto: number;
    estadoPago: string;
  };
}
