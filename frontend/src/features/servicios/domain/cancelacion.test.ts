import { describe, expect, it } from 'vitest';
import {
  MSG_TARIFA_POR_DEFINIR,
  textoCosto,
  textoResultado,
  textoSinCostoHasta,
  textoTiempoRestante,
  type CotizacionCancelacion,
} from './cancelacion';

const base: CotizacionCancelacion = {
  estadoPermiteCancelar: true,
  aplicaCobro: false,
  monto: null,
  minutosRestantes: 200,
  horaVencida: false,
  // 20:45 UTC = 3:45 p. m. en Colombia
  limiteSinCobro: '2026-10-12T20:45:00.000Z',
  conductorAsignado: false,
  ahora: '2026-10-12T17:25:00.000Z',
};

describe('textoTiempoRestante', () => {
  it.each([
    [200, 'Faltan 3 h 20 min para tu servicio'],
    [180, 'Faltan 3 h para tu servicio'],
    [60, 'Falta 1 h para tu servicio'],
    [119, 'Faltan 1 h 59 min para tu servicio'],
    [45, 'Faltan 45 min para tu servicio'],
    [1, 'Falta 1 min para tu servicio'],
    [0, 'Falta menos de 1 min para tu servicio'],
    [1620, 'Faltan 1 d 3 h para tu servicio'],
    [1440, 'Falta 1 d para tu servicio'],
    [3060, 'Faltan 2 d 3 h para tu servicio'],
    [2880, 'Faltan 2 d para tu servicio'],
  ])('%i min → «%s»', (minutosRestantes, esperado) => {
    expect(textoTiempoRestante({ ...base, minutosRestantes })).toBe(esperado);
  });

  it('hora vencida → «La hora de recogida ya pasó», sin importar los minutos', () => {
    expect(textoTiempoRestante({ ...base, horaVencida: true, minutosRestantes: 0 })).toBe('La hora de recogida ya pasó');
    expect(textoTiempoRestante({ ...base, horaVencida: true, minutosRestantes: 50 })).toBe('La hora de recogida ya pasó');
  });
});

describe('textoCosto', () => {
  it('sin cobro: no tiene costo', () => {
    expect(textoCosto(base)).toBe('Cancelar ahora no tiene costo');
  });

  it('con cobro y monto: lo muestra en pesos', () => {
    expect(textoCosto({ ...base, aplicaCobro: true, monto: 15000 })).toBe('Cancelar ahora tiene un costo de $ 15.000 por desplazamiento');
  });

  it('con cobro y monto nulo: «valor por definir», sin ningún número', () => {
    const t = textoCosto({ ...base, aplicaCobro: true, monto: null });
    expect(t).toBe(`Se cobrará una tarifa de desplazamiento (${MSG_TARIFA_POR_DEFINIR})`);
    expect(t).not.toMatch(/\d/);
  });

  it.each([0, -5, Number.NaN, Infinity, '15000' as unknown as number])('con cobro y monto inválido (%s): «valor por definir»', (monto) => {
    expect(textoCosto({ ...base, aplicaCobro: true, monto })).toBe(`Se cobrará una tarifa de desplazamiento (${MSG_TARIFA_POR_DEFINIR})`);
  });
});

describe('textoSinCostoHasta', () => {
  it('solo con conductor asignado y sin cobro', () => {
    expect(textoSinCostoHasta({ ...base, conductorAsignado: true })).toBe('Sin costo hasta las 3:45 p. m.');
  });
  it('sin conductor → null (no hay cobro posible)', () => {
    expect(textoSinCostoHasta(base)).toBeNull();
  });
  it('con cobro → null (ya pasó el límite)', () => {
    expect(textoSinCostoHasta({ ...base, conductorAsignado: true, aplicaCobro: true })).toBeNull();
  });
  it('límite ilegible → null', () => {
    expect(textoSinCostoHasta({ ...base, conductorAsignado: true, limiteSinCobro: 'basura' })).toBeNull();
  });
});

describe('textoResultado', () => {
  it('sin cobro', () => {
    expect(textoResultado({ aplicoCobro: false, monto: null })).toBe('Servicio cancelado. No tuvo costo');
  });
  it('con cobro y monto', () => {
    expect(textoResultado({ aplicoCobro: true, monto: 15000 })).toBe('Servicio cancelado. Se registró un cobro por desplazamiento de $ 15.000');
  });
  it('con cobro y monto nulo', () => {
    expect(textoResultado({ aplicoCobro: true, monto: null })).toBe(`Servicio cancelado. Se registrará una tarifa de desplazamiento (${MSG_TARIFA_POR_DEFINIR})`);
  });
  it('sin resultado (respuesta de un backend anterior) → solo «Servicio cancelado»', () => {
    expect(textoResultado(undefined)).toBe('Servicio cancelado');
  });
});

describe('nunca NaN, undefined ni null en los textos', () => {
  const rotas = [
    {},
    { minutosRestantes: Number.NaN },
    { minutosRestantes: -10 },
    { minutosRestantes: undefined },
    { aplicaCobro: true, monto: undefined },
    { limiteSinCobro: undefined, conductorAsignado: true },
  ] as unknown as Partial<CotizacionCancelacion>[];

  it.each(rotas.map((r, i) => [i, r] as const))('entrada rota n.º %i', (_i, parcial) => {
    const c = { ...base, ...parcial } as CotizacionCancelacion;
    for (const t of [textoTiempoRestante(c), textoCosto(c), textoSinCostoHasta(c) ?? '']) {
      expect(t).not.toMatch(/NaN|undefined|null|Infinity/);
    }
  });
});
