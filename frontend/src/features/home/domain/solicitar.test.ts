import { describe, expect, it } from 'vitest';
import { construirSeleccion } from '@/features/servicios/domain/seleccion';
import type { TipoLavado, VehiculoSeleccionable } from '@/features/servicios/domain/tipos';
import { decidirSolicitud } from './solicitar';

const tipo: TipoLavado = { id: 't1', nombre: 'Estándar', descripcion: 'Lavado básico', precioBase: 45000 };
const vehiculo: VehiculoSeleccionable = { id: 'v1', placa: 'abc123', marca: 'RENAULT', linea: 'LOGAN', modelo: 2020, color: 'GRIS' };

describe('decidirSolicitud', () => {
  it('con tipo válido y vehículo: continúa con la misma selección que arma «Reservar lavado»', () => {
    const decision = decidirSolicitud(tipo, vehiculo);
    expect(decision).toEqual({ tipo: 'continuar', seleccion: construirSeleccion(tipo, vehiculo) });
  });

  it('la selección solo lleva los IDs como verdad; el precio es informativo', () => {
    const decision = decidirSolicitud(tipo, vehiculo);
    if (decision.tipo !== 'continuar') throw new Error('debía continuar');
    expect(decision.seleccion.tipoLavadoId).toBe('t1');
    expect(decision.seleccion.vehiculoId).toBe('v1');
  });

  it('sin vehículo: avisa y lleva a registrar uno', () => {
    expect(decidirSolicitud(tipo, null)).toEqual({ tipo: 'sinVehiculo' });
  });

  it('tipo sin precio válido: bloqueada, con o sin vehículo', () => {
    const sinPrecio = { ...tipo, precioBase: Number.NaN };
    expect(decidirSolicitud(sinPrecio, vehiculo)).toEqual({ tipo: 'bloqueada' });
    expect(decidirSolicitud(sinPrecio, null)).toEqual({ tipo: 'bloqueada' });
  });
});
