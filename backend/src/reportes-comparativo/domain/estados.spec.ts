import { describe, expect, it } from 'vitest';
import { ESTADOS_COMPARATIVO, esBorrador, esEstadoComparativo, esTerminal, esTransicionValida, habilitaEntrega, puedeVerElCliente } from './estados.js';

const VALIDAS: ReadonlyArray<[string, string]> = [
  ['generando', 'borrador_ia'],
  ['generando', 'borrador_manual'],
  ['borrador_ia', 'confirmado_conductor'],
  ['borrador_manual', 'confirmado_conductor'],
  ['confirmado_conductor', 'validado_cliente'],
  ['confirmado_conductor', 'con_desacuerdo'],
  ['con_desacuerdo', 'resuelto_admin'],
];

describe('HU19 · estados del reporte comparativo', () => {
  it('tiene los siete estados del diseño', () => {
    expect([...ESTADOS_COMPARATIVO]).toEqual([
      'generando', 'borrador_ia', 'borrador_manual', 'confirmado_conductor', 'validado_cliente', 'con_desacuerdo', 'resuelto_admin',
    ]);
  });

  it('solo existen las siete transiciones del diagrama; todas las demás son inválidas', () => {
    const validas = new Set(VALIDAS.map(([a, b]) => `${a}>${b}`));
    for (const de of ESTADOS_COMPARATIVO) {
      for (const a of ESTADOS_COMPARATIVO) {
        expect(esTransicionValida(de, a), `${de} > ${a}`).toBe(validas.has(`${de}>${a}`));
      }
    }
  });

  it('los terminales no tienen salida', () => {
    for (const t of ['validado_cliente', 'resuelto_admin'] as const) {
      expect(esTerminal(t)).toBe(true);
      for (const a of ESTADOS_COMPARATIVO) expect(esTransicionValida(t, a)).toBe(false);
    }
    expect(ESTADOS_COMPARATIVO.filter(esTerminal)).toHaveLength(2);
  });

  it('el conductor audita solo en borrador', () => {
    expect(ESTADOS_COMPARATIVO.filter(esBorrador)).toEqual(['borrador_ia', 'borrador_manual']);
  });

  it('el cliente nunca ve un reporte generándose o en borrador (RH19-40)', () => {
    expect(ESTADOS_COMPARATIVO.filter(puedeVerElCliente)).toEqual(['confirmado_conductor', 'validado_cliente', 'con_desacuerdo', 'resuelto_admin']);
  });

  it('solo se entrega con el reporte validado o resuelto (RH19-50)', () => {
    expect(ESTADOS_COMPARATIVO.filter(habilitaEntrega)).toEqual(['validado_cliente', 'resuelto_admin']);
  });

  it('esEstadoComparativo rechaza lo que no es un estado, incluidos nombres de Object.prototype', () => {
    for (const malo of ['toString', '__proto__', 'constructor', '', 'aceptado', null, undefined, 1, {}]) {
      expect(esEstadoComparativo(malo)).toBe(false);
    }
    expect(esTransicionValida('toString' as never, 'borrador_ia')).toBe(false);
  });
});
