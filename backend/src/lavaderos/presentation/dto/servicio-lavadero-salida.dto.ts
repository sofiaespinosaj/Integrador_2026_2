import type { ServicioLavaderoOperativo } from '../../domain/lavadero.entity.js';

export class ServicioLavaderoSalidaDto {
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

  static fromEntity(e: ServicioLavaderoOperativo): ServicioLavaderoSalidaDto {
    return {
      id: e.id,
      placaVehiculo: e.placaVehiculo,
      vehiculo: e.vehiculo,
      fechaHora: e.fechaHora,
      tipoLavado: e.tipoLavado,
      estado: e.estado,
      precio: e.precio,
      gananciaLavadero: e.gananciaLavadero,
    };
  }
}
