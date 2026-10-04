import { describe, expect, it } from 'vitest';
import { formatearCop } from './precio';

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
});
