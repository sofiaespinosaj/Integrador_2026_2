export interface TipoLavado {
  id: string;
  nombre: string;
  descripcion: string | null;
  precio_base: number;
  activo: boolean;
}

export interface Vehiculo {
  id: string;
  cliente_id: string;
  placa: string;
  marca: string;
  linea: string;
  modelo: number;
  color: string;
  tipo_vehiculo: string;
  tiene_seguro: boolean;
}

export interface SolicitarServicioReq {
  vehiculoId: string;
  tipoLavadoId: string;
}

export interface SolicitarServicioRes {
  message: string;
  vehiculoId: string;
  tipoLavadoId: string;
}
