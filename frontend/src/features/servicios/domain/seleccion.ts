import type { SeleccionLavado, TipoLavado, VehiculoSeleccionable } from './tipos';

// "RENAULT LOGAN · ABC123"; si faltan marca y línea, solo la placa.
export function etiquetaVehiculo(vehiculo: VehiculoSeleccionable): string {
  const nombre = [vehiculo.marca, vehiculo.linea].filter(Boolean).join(' ');
  const placa = vehiculo.placa.toUpperCase();
  return nombre ? `${nombre} · ${placa}` : placa;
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
