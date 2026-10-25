import { describe, expect, it } from 'vitest';
import { ErrorComparativo } from '../application/errores-comparativo.js';
import { LIMITES_PETICIONES_COMPARATIVO, LimitadorComparativos } from './limitador-comparativos.js';

describe('HU19 · límite de peticiones por usuario (RH19-73)', () => {
  it('tiene los cupos del diseño: lectura 60, escritura 20, fotos 120 por minuto', () => {
    expect(LIMITES_PETICIONES_COMPARATIVO).toEqual({ lectura: 60, escritura: 20, fotos: 120 });
    expect(Object.isFrozen(LIMITES_PETICIONES_COMPARATIVO)).toBe(true);
  });

  it('deja pasar hasta el cupo y luego responde 429 con cuánto esperar', () => {
    const l = new LimitadorComparativos({ lectura: 2, escritura: 1, fotos: 1 }, () => 0);
    l.exigir('u1', 'escritura');
    try {
      l.exigir('u1', 'escritura');
      expect.fail('debía limitar');
    } catch (e) {
      expect((e as ErrorComparativo).code).toBe('DEMASIADAS_PETICIONES');
      expect((e as ErrorComparativo).getStatus()).toBe(429);
      expect((e as ErrorComparativo).getResponse()).toMatchObject({ esperaSegundos: expect.any(Number) });
    }
  });

  it('los tres cubos y los usuarios son independientes', () => {
    const l = new LimitadorComparativos({ lectura: 1, escritura: 1, fotos: 1 }, () => 0);
    l.exigir('u1', 'lectura');
    l.exigir('u1', 'escritura');
    l.exigir('u1', 'fotos');
    l.exigir('u2', 'lectura');
    expect(() => l.exigir('u1', 'lectura')).toThrow(ErrorComparativo);
  });

  it('la ventana se libera con el tiempo y los intentos rechazados no la alargan', () => {
    let ahora = 0;
    const l = new LimitadorComparativos({ lectura: 1, escritura: 1, fotos: 1 }, () => ahora);
    l.exigir('u1', 'lectura');
    for (let i = 0; i < 5; i++) expect(() => l.exigir('u1', 'lectura')).toThrow();
    ahora = 61_000;
    expect(() => l.exigir('u1', 'lectura')).not.toThrow();
  });

  it('un usuario vacío no tiene cupo propio: se le niega', () => {
    const l = new LimitadorComparativos();
    expect(() => l.exigir('', 'lectura')).toThrowError(expect.objectContaining({ code: 'PROHIBIDO' }));
  });
});
