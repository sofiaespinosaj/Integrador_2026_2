import { describe, expect, it } from 'vitest';
import type { TipoLavado } from '@/features/servicios/domain/tipos';
import { servicioDestacado } from './destacado';

const tipo = (id: string, precioBase: number): TipoLavado => ({ id, nombre: `Tipo ${id}`, descripcion: null, precioBase });
const lista = (n: number) => Array.from({ length: n }, (_, i) => tipo(String(i), 30000 + i * 10000));

describe('servicioDestacado (regla provisional floor((n-1)/2))', () => {
  it.each([
    [0, null],
    [1, '0'],
    [2, '0'],
    [3, '1'],
    [4, '1'],
    [5, '2'],
  ])('con %i tipos destaca el índice %s', (n, id) => {
    expect(servicioDestacado(lista(n))?.id ?? null).toBe(id);
  });

  it('con 4 tipos cae en el segundo', () => {
    expect(servicioDestacado(lista(4))?.nombre).toBe('Tipo 1');
  });

  it('si el elegido no tiene precio válido, no se destaca ninguno', () => {
    const tipos = [tipo('a', 30000), { ...tipo('b', 0), precioBase: Number.NaN }, tipo('c', 60000)];
    expect(servicioDestacado(tipos)).toBeNull();
  });

  it('no modifica la lista', () => {
    const tipos = lista(4);
    const copia = structuredClone(tipos);
    servicioDestacado(tipos);
    expect(tipos).toEqual(copia);
  });
});
