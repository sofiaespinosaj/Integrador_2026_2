import { describe, expect, it } from 'vitest';
import type { VehiculoSeleccionable } from '@/features/servicios/domain/tipos';
import { resolverVehiculoSeleccionado } from './vehiculo';

const v = (id: string): VehiculoSeleccionable => ({ id, placa: id.toUpperCase(), marca: null, linea: null, modelo: null, color: null });

describe('resolverVehiculoSeleccionado', () => {
  it('devuelve el elegido si existe', () => {
    expect(resolverVehiculoSeleccionado([v('a'), v('b'), v('c')], 'b')?.id).toBe('b');
  });

  it('si el elegido ya no existe, el primero', () => {
    expect(resolverVehiculoSeleccionado([v('a'), v('b')], 'borrado')?.id).toBe('a');
  });

  it('sin elección previa, el primero', () => {
    expect(resolverVehiculoSeleccionado([v('a'), v('b')], null)?.id).toBe('a');
  });

  it('con un solo vehículo, ese', () => {
    expect(resolverVehiculoSeleccionado([v('a')], 'otro')?.id).toBe('a');
  });

  it('sin vehículos, null (aunque haya un id elegido)', () => {
    expect(resolverVehiculoSeleccionado([], null)).toBeNull();
    expect(resolverVehiculoSeleccionado([], 'a')).toBeNull();
  });
});
