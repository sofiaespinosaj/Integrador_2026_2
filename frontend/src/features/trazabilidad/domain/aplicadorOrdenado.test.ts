import { describe, expect, it } from 'vitest';
import { crearAplicadorOrdenado } from './aplicadorOrdenado';

const T1 = '2026-10-07T20:00:00.000Z';
const T2 = '2026-10-07T20:00:05.000Z';

describe('crearAplicadorOrdenado', () => {
  it('aplica la primera respuesta y las posteriores', () => {
    const a = crearAplicadorOrdenado();
    const s1 = a.siguiente();
    expect(a.aplicar(s1, T1)).toBe(true);
    const s2 = a.siguiente();
    expect(a.aplicar(s2, T2)).toBe(true);
  });

  it('descarta la respuesta de una lectura anterior que llega tarde (fuera de orden)', () => {
    const a = crearAplicadorOrdenado();
    const vieja = a.siguiente();
    const nueva = a.siguiente();
    expect(a.aplicar(nueva, T2)).toBe(true);
    expect(a.aplicar(vieja, T1)).toBe(false);
  });

  it('descarta una respuesta cuyo generadoAt es anterior al ya aplicado, aunque su lectura sea posterior', () => {
    const a = crearAplicadorOrdenado();
    const s1 = a.siguiente();
    const s2 = a.siguiente();
    expect(a.aplicar(s1, T2)).toBe(true);
    expect(a.aplicar(s2, T1)).toBe(false);
  });

  it('un generadoAt igual se acepta (una relectura idéntica por un evento duplicado)', () => {
    const a = crearAplicadorOrdenado();
    expect(a.aplicar(a.siguiente(), T1)).toBe(true);
    expect(a.aplicar(a.siguiente(), T1)).toBe(true);
  });

  it('la misma lectura no se aplica dos veces', () => {
    const a = crearAplicadorOrdenado();
    const s = a.siguiente();
    expect(a.aplicar(s, T1)).toBe(true);
    expect(a.aplicar(s, T2)).toBe(false);
  });

  it('esAntigua: hay una lectura más nueva pedida o ya aplicada', () => {
    const a = crearAplicadorOrdenado();
    const s1 = a.siguiente();
    expect(a.esAntigua(s1)).toBe(false);
    const s2 = a.siguiente();
    expect(a.esAntigua(s1)).toBe(true);
    expect(a.esAntigua(s2)).toBe(false);
    a.aplicar(s2, T1);
    expect(a.esAntigua(s2)).toBe(true);
  });

  it('un generadoAt que no es texto no rompe: solo cuenta la secuencia', () => {
    const a = crearAplicadorOrdenado();
    expect(a.aplicar(a.siguiente(), undefined as unknown as string)).toBe(true);
    expect(a.aplicar(a.siguiente(), T1)).toBe(true);
  });
});
