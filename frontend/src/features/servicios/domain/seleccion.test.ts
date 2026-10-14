import { describe, expect, it } from 'vitest';
import { construirSeleccion, detalleVehiculo, etiquetaVehiculo, tipoSeleccionable, tituloVehiculo } from './seleccion';
import type { TipoLavado, VehiculoSeleccionable } from './tipos';

const tipo: TipoLavado = { id: 'tipo-1', nombre: '10/10', descripcion: 'Premium', precioBase: 90000 };
const vehiculo: VehiculoSeleccionable = {
  id: 'veh-1',
  placa: 'abc123',
  marca: 'RENAULT',
  linea: 'LOGAN',
  modelo: 2020,
  color: 'GRIS',
};

describe('etiquetaVehiculo', () => {
  it('marca, línea y placa en mayúsculas', () => {
    expect(etiquetaVehiculo(vehiculo)).toBe('RENAULT LOGAN · ABC123');
  });

  it('solo marca o solo línea', () => {
    expect(etiquetaVehiculo({ ...vehiculo, linea: null })).toBe('RENAULT · ABC123');
    expect(etiquetaVehiculo({ ...vehiculo, marca: null })).toBe('LOGAN · ABC123');
  });

  it('sin marca ni línea, solo la placa', () => {
    expect(etiquetaVehiculo({ ...vehiculo, marca: null, linea: null })).toBe('ABC123');
  });
});

describe('tituloVehiculo y detalleVehiculo', () => {
  it('primera línea con marca y línea; segunda con placa, modelo y color', () => {
    expect(tituloVehiculo(vehiculo)).toBe('RENAULT LOGAN');
    expect(detalleVehiculo(vehiculo)).toBe('ABC123 · 2020 · GRIS');
  });

  it('sin marca ni línea, el título es «Vehículo»', () => {
    expect(tituloVehiculo({ ...vehiculo, marca: null, linea: null })).toBe('Vehículo');
  });

  it('el detalle omite lo que falta pero siempre trae la placa', () => {
    expect(detalleVehiculo({ ...vehiculo, modelo: null, color: null })).toBe('ABC123');
    expect(detalleVehiculo({ ...vehiculo, color: null })).toBe('ABC123 · 2020');
    expect(detalleVehiculo({ ...vehiculo, modelo: null })).toBe('ABC123 · GRIS');
  });
});

describe('tipoSeleccionable', () => {
  it('se puede elegir con un precio válido', () => {
    expect(tipoSeleccionable(tipo)).toBe(true);
    expect(tipoSeleccionable({ ...tipo, precioBase: 0 })).toBe(true);
  });

  it('no se puede elegir sin precio válido (undefined, NaN, texto, negativo)', () => {
    for (const precioBase of [undefined, null, NaN, Infinity, -1, '90000']) {
      expect(tipoSeleccionable({ ...tipo, precioBase } as unknown as TipoLavado)).toBe(false);
    }
  });
});

describe('construirSeleccion', () => {
  it('los IDs son la selección y el resumen es solo para mostrar', () => {
    expect(construirSeleccion(tipo, vehiculo)).toEqual({
      tipoLavadoId: 'tipo-1',
      vehiculoId: 'veh-1',
      resumen: { tipoNombre: '10/10', precioMostrado: 90000, vehiculoEtiqueta: 'RENAULT LOGAN · ABC123' },
    });
  });

  it('no arrastra otros datos del vehículo ni del tipo', () => {
    const seleccion = construirSeleccion(tipo, vehiculo);
    expect(Object.keys(seleccion).sort()).toEqual(['resumen', 'tipoLavadoId', 'vehiculoId']);
    expect(Object.keys(seleccion.resumen).sort()).toEqual(['precioMostrado', 'tipoNombre', 'vehiculoEtiqueta']);
  });
});
