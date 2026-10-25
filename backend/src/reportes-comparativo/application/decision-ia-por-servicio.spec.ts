import { describe, expect, it } from 'vitest';
import { iaPermitidaParaCliente, leerPoliticaIaPorCuenta } from '../domain/ia-por-cuenta.js';
import { DecisionIaPorServicio } from './decision-ia-por-servicio.js';

const CLIENTE = '11111111-1111-4111-8111-111111111111';
const OTRO = '22222222-2222-4222-8222-222222222222';

const decision = (activo: boolean, lista: string | undefined) => {
  const politica = leerPoliticaIaPorCuenta(lista);
  return new DecisionIaPorServicio({ activo }, (id) => iaPermitidaParaCliente(politica, id));
};

describe('HU19 · decisión de la IA por servicio (RH19-31b, CA 42)', () => {
  it('IA encendida con la lista vacía o ausente: no se aplica a ningún servicio', () => {
    for (const lista of [undefined, '', '   ']) expect(decision(true, lista).decidir({ clienteId: CLIENTE })).toBe(false);
  });

  it('con el cliente en la lista sí; con otro cliente no; con «*» todos', () => {
    expect(decision(true, CLIENTE).decidir({ clienteId: CLIENTE })).toBe(true);
    expect(decision(true, CLIENTE).decidir({ clienteId: OTRO })).toBe(false);
    expect(decision(true, '*').decidir({ clienteId: OTRO })).toBe(true);
  });

  it('con el comparador inactivo nunca, ni siquiera con «*» o con el cliente en la lista', () => {
    expect(decision(false, '*').decidir({ clienteId: CLIENTE })).toBe(false);
    expect(decision(false, CLIENTE).decidir({ clienteId: CLIENTE })).toBe(false);
  });

  it('un servicio sin cliente nunca usa la IA, ni con «*»', () => {
    expect(decision(true, '*').decidir({ clienteId: null })).toBe(false);
  });
});
