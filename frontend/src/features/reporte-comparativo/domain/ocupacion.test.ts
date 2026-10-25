import { describe, expect, it } from 'vitest';
import { CLAVE_MASIVA_CONFIRMAR, CLAVE_MASIVA_SIN_DIFERENCIAS, claveAngulo, claveDiferencia, estaOcupado, hayAlgoEnCurso, reservar } from './ocupacion';

// HU19 · T38 (ajuste de UX) — El «en curso» se lleva POR OBJETIVO: por ángulo (marcas y «Agregar diferencia») y por id de diferencia (confirmar, corregir, descartar,
// reabrir). Las dos acciones masivas afectan a todo el reporte y bloquean mientras corren. PURO.
describe('claves por objetivo', () => {
  it('un ángulo y una diferencia con el mismo texto no se confunden', () => {
    expect(claveAngulo('frente')).not.toBe(claveDiferencia('frente'));
  });
});

describe('estaOcupado', () => {
  it('solo el objetivo reservado está ocupado; los demás ángulos y diferencias siguen libres', () => {
    const ocupadas = new Set([claveAngulo('frente')]);
    expect(estaOcupado(ocupadas, claveAngulo('frente'))).toBe(true);
    expect(estaOcupado(ocupadas, claveAngulo('atras'))).toBe(false);
    expect(estaOcupado(ocupadas, claveDiferencia('d1'))).toBe(false);
  });

  it('con una acción masiva en curso, TODO está ocupado', () => {
    for (const masiva of [CLAVE_MASIVA_CONFIRMAR, CLAVE_MASIVA_SIN_DIFERENCIAS]) {
      const ocupadas = new Set([masiva]);
      expect(estaOcupado(ocupadas, claveAngulo('frente'))).toBe(true);
      expect(estaOcupado(ocupadas, claveDiferencia('d1'))).toBe(true);
    }
  });

  it('sin nada en curso, nada está ocupado', () => {
    expect(estaOcupado(new Set(), claveAngulo('frente'))).toBe(false);
    expect(hayAlgoEnCurso(new Set())).toBe(false);
    expect(hayAlgoEnCurso(new Set([claveDiferencia('d1')]))).toBe(true);
  });
});

describe('reservar', () => {
  it('objetivos distintos se reservan a la vez', () => {
    const ocupadas = new Set<string>();
    expect(reservar(ocupadas, claveAngulo('frente'))).toBe(true);
    expect(reservar(ocupadas, claveAngulo('atras'))).toBe(true);
    expect(reservar(ocupadas, claveDiferencia('d1'))).toBe(true);
    expect(ocupadas.size).toBe(3);
  });

  it('el mismo objetivo no se reserva dos veces (el toque doble no duplica la petición)', () => {
    const ocupadas = new Set<string>();
    expect(reservar(ocupadas, claveDiferencia('d1'))).toBe(true);
    expect(reservar(ocupadas, claveDiferencia('d1'))).toBe(false);
    expect(ocupadas.size).toBe(1);
  });

  it('una masiva no arranca si hay algo en curso, y nada arranca mientras corre una masiva', () => {
    const conObjetivo = new Set([claveAngulo('frente')]);
    expect(reservar(conObjetivo, CLAVE_MASIVA_CONFIRMAR)).toBe(false);
    const conMasiva = new Set<string>();
    expect(reservar(conMasiva, CLAVE_MASIVA_SIN_DIFERENCIAS)).toBe(true);
    expect(reservar(conMasiva, claveAngulo('frente'))).toBe(false);
    expect(reservar(conMasiva, CLAVE_MASIVA_CONFIRMAR)).toBe(false);
    expect(conMasiva.size).toBe(1);
  });
});
