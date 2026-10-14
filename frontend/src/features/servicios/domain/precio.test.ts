import { describe, expect, it } from 'vitest';
import { esPrecioValido, formatearCop, PRECIO_NO_DISPONIBLE } from './precio';

describe('formatearCop', () => {
  it('cero', () => {
    expect(formatearCop(0)).toBe('$ 0');
  });

  it('menos de mil, sin separador', () => {
    expect(formatearCop(950)).toBe('$ 950');
  });

  it('miles con punto', () => {
    expect(formatearCop(45000)).toBe('$ 45.000');
    expect(formatearCop(90000)).toBe('$ 90.000');
    expect(formatearCop(30000)).toBe('$ 30.000');
  });

  it('millones con dos puntos', () => {
    expect(formatearCop(1250000)).toBe('$ 1.250.000');
  });

  it('redondea los decimales (pesos enteros)', () => {
    expect(formatearCop(45000.4)).toBe('$ 45.000');
    expect(formatearCop(45000.6)).toBe('$ 45.001');
  });

  it.each([undefined, null, NaN, Infinity, -Infinity, -1, '45000', '', {}, []])(
    'un precio inválido (%j) muestra «Precio no disponible» y nunca «NaN»',
    (invalido) => {
      expect(formatearCop(invalido)).toBe(PRECIO_NO_DISPONIBLE);
      expect(formatearCop(invalido)).not.toContain('NaN');
    },
  );
});

describe('esPrecioValido', () => {
  it('acepta números finitos y no negativos', () => {
    expect(esPrecioValido(0)).toBe(true);
    expect(esPrecioValido(45000)).toBe(true);
    expect(esPrecioValido(45000.5)).toBe(true);
  });

  it('rechaza todo lo demás', () => {
    for (const invalido of [undefined, null, NaN, Infinity, -5, '45000', true]) {
      expect(esPrecioValido(invalido)).toBe(false);
    }
  });
});
