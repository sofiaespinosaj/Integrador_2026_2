import { esPrecioValido } from './precio';
import type { SeleccionLavado, TipoLavado, VehiculoSeleccionable } from './tipos';

// "RENAULT LOGAN · ABC123"; si faltan marca y línea, solo la placa.
export function etiquetaVehiculo(vehiculo: VehiculoSeleccionable): string {
  const nombre = [vehiculo.marca, vehiculo.linea].filter(Boolean).join(' ');
  const placa = vehiculo.placa.toUpperCase();
  return nombre ? `${nombre} · ${placa}` : placa;
}

// Un tipo sin precio válido se muestra pero no se puede elegir (nunca se sigue con un precio dudoso).
export function tipoSeleccionable(tipo: TipoLavado): boolean {
  return esPrecioValido(tipo.precioBase);
}

export function construirSeleccion(tipo: TipoLavado, vehiculo: VehiculoSeleccionable): SeleccionLavado {
  return {
    tipoLavadoId: tipo.id,
    vehiculoId: vehiculo.id,
    resumen: {
      tipoNombre: tipo.nombre,
      precioMostrado: tipo.precioBase,
      vehiculoEtiqueta: etiquetaVehiculo(vehiculo),
    },
  };
}
