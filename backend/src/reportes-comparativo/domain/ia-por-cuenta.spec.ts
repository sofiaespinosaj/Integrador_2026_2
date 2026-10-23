import { describe, expect, it } from 'vitest';
import { iaPermitidaParaCliente, leerPoliticaIaPorCuenta } from './ia-por-cuenta.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const OTRO = '33333333-3333-4333-8333-333333333333';

describe('HU19 · alcance de la IA por cuenta (RH19-31b, CA 42)', () => {
  it('vacía, ausente o solo espacios: ningún servicio', () => {
    for (const valor of [undefined, null, '', '   ', ',', ' , ,, ']) {
      const p = leerPoliticaIaPorCuenta(valor);
      expect(iaPermitidaParaCliente(p, A), JSON.stringify(valor)).toBe(false);
      expect(p.todos).toBe(false);
      expect(p.ids.size).toBe(0);
    }
  });

  it('con el cliente en la lista sí; con otro cliente no', () => {
    const p = leerPoliticaIaPorCuenta(A);
    expect(iaPermitidaParaCliente(p, A)).toBe(true);
    expect(iaPermitidaParaCliente(p, OTRO)).toBe(false);
  });

  it('acepta varios ids con espacios y entradas vacías, y compara sin distinguir mayúsculas', () => {
    const p = leerPoliticaIaPorCuenta(`  ${A.toUpperCase()} , ,${B}, `);
    expect(iaPermitidaParaCliente(p, A)).toBe(true);
    expect(iaPermitidaParaCliente(p, B.toUpperCase())).toBe(true);
    expect(iaPermitidaParaCliente(p, ` ${B} `)).toBe(true);
    expect(iaPermitidaParaCliente(p, OTRO)).toBe(false);
  });

  it('«*» permite a todos, también cuando va junto a ids', () => {
    for (const valor of ['*', ' * ', `${A},*`, `*,${A}`]) {
      const p = leerPoliticaIaPorCuenta(valor);
      expect(p.todos).toBe(true);
      expect(iaPermitidaParaCliente(p, OTRO)).toBe(true);
    }
  });

  it('«*» no abre la puerta a un cliente vacío o que no es un texto', () => {
    const p = leerPoliticaIaPorCuenta('*');
    for (const malo of [undefined, null, '', '   ', 5, {}, []]) expect(iaPermitidaParaCliente(p, malo)).toBe(false);
  });

  it('las entradas que no son UUID se ignoran y solo se cuentan', () => {
    const p = leerPoliticaIaPorCuenta(`${A}, abc, 1234, ${B.slice(0, 30)}, juan@correo.com`);
    expect(p.invalidas).toBe(4);
    expect(p.ids.size).toBe(1);
    expect(iaPermitidaParaCliente(p, 'abc')).toBe(false);
    expect(iaPermitidaParaCliente(p, 'juan@correo.com')).toBe(false);
  });

  it('una entrada inválida NO convierte la lista en «todos» (comodines parciales no existen)', () => {
    for (const valor of ['**', '*x', 'a*', '.*', '%']) {
      const p = leerPoliticaIaPorCuenta(valor);
      expect(p.todos).toBe(false);
      expect(iaPermitidaParaCliente(p, A)).toBe(false);
    }
  });

  it('la política es inmutable', () => {
    expect(Object.isFrozen(leerPoliticaIaPorCuenta(A))).toBe(true);
  });
});
