import { describe, expect, it } from 'vitest';
import { fechaLegible } from './fecha';

describe('fechaLegible', () => {
  it('muestra la fecha en hora de Colombia', () => {
    expect(fechaLegible('2026-09-30T17:47:58.136+00:00')).toBe('30 de septiembre de 2026');
  });

  it('a las 2 a. m. UTC todavía es el día anterior en Colombia', () => {
    expect(fechaLegible('2026-10-01T02:00:00Z')).toBe('30 de septiembre de 2026');
  });

  it('si no es una fecha, la deja igual', () => {
    expect(fechaLegible('[FECHA DE ENTRADA EN VIGENCIA]')).toBe('[FECHA DE ENTRADA EN VIGENCIA]');
  });
});
