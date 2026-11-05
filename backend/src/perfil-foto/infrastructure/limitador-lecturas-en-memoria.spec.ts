import { describe, expect, it } from 'vitest';
import { LimitadorLecturasEnMemoria } from './limitador-lecturas-en-memoria.js';

describe('LimitadorLecturasEnMemoria', () => {
  it('permite 60 lecturas por minuto por usuario y avisa cuánto esperar', () => {
    let t = 0;
    const l = new LimitadorLecturasEnMemoria(undefined, undefined, () => t);
    for (let i = 0; i < 60; i += 1) expect(l.intentar('u1')).toEqual({ permitido: true });
    expect(l.intentar('u1')).toEqual({ permitido: false, esperaSegundos: 60 });
    expect(l.intentar('u2')).toEqual({ permitido: true });
    t = 60_001;
    expect(l.intentar('u1')).toEqual({ permitido: true });
  });

  it('un usuario vacío es un error de programación, no una lectura anónima', () => {
    expect(() => new LimitadorLecturasEnMemoria().intentar('')).toThrow();
  });
});
