import { describe, expect, it } from 'vitest';
import { PLANTILLA_ANGULOS } from '../../inspecciones/domain/plantilla-angulos.js';
import { ANGULOS_COMPARATIVO } from './angulos.js';

describe('HU19 · ángulos del comparativo', () => {
  it('son todos los de la plantilla v1, en su orden, sin repetir', () => {
    expect([...ANGULOS_COMPARATIVO]).toEqual(PLANTILLA_ANGULOS.map((a) => a.id));
    expect(new Set(ANGULOS_COMPARATIVO).size).toBe(ANGULOS_COMPARATIVO.length);
  });

  it('cada id cumple el CHECK de la base (^[a-z_]{1,50}$)', () => {
    for (const id of ANGULOS_COMPARATIVO) expect(id).toMatch(/^[a-z_]{1,50}$/);
  });

  it('la lista es inmutable', () => {
    expect(Object.isFrozen(ANGULOS_COMPARATIVO)).toBe(true);
  });
});
