import {
  LIMITES_REPORTE,
  estimarTokensLote,
  plazoSinRespuestaVencido,
  puedeLlamar,
  resolverLimites,
} from './limites.js';
import { MAX_HALLAZGOS_POR_FOTO, MAX_HALLAZGOS_POR_REPORTE } from './validador-salida.js';

// HU15 · T07 · RH15-06, RH15-09, RH15-34, RH15-38. Los límites del reporte viven en UN solo lugar y se pueden sobreescribir por variable
// de entorno, con validación (un valor absurdo detiene el arranque en vez de abrir un hueco de costo).
describe('valores por defecto', () => {
  it('son los acordados', () => {
    expect(LIMITES_REPORTE).toEqual({
      maxLlamadasPorServicio: 6,
      maxTokensPorServicio: 40_000,
      maxRondas: 3,
      horasSinRespuesta: 24,
      maxIntentos: 3,
      leaseSegundos: 300,
      timeoutLlamadaMs: 60_000,
      concurrenciaMaxima: 2,
      tokensPorImagen: 1024,
      tokensDelPrompt: 600,
      tokensMaxDeSalida: 3000,
    });
  });

  it('están congelados: nadie los cambia en caliente', () => {
    expect(Object.isFrozen(LIMITES_REPORTE)).toBe(true);
  });

  it('el reclamo dura más que tres lotes seguidos al tiempo máximo (no se reclama algo que aún corre)', () => {
    expect(LIMITES_REPORTE.leaseSegundos * 1000).toBeGreaterThan(3 * LIMITES_REPORTE.timeoutLlamadaMs);
  });

  it('los topes de hallazgos son 10 por foto y 60 por reporte', () => {
    expect(MAX_HALLAZGOS_POR_FOTO).toBe(10);
    expect(MAX_HALLAZGOS_POR_REPORTE).toBe(60);
  });
});

describe('estimarTokensLote', () => {
  it.each([
    [0, 3600],
    [1, 4624],
    [3, 6672],
    [5, 8720],
  ])('%s fotos → %s tokens (1 024 por foto + 600 de prompt + 3 000 de salida)', (fotos, esperado) => {
    expect(estimarTokensLote(fotos)).toBe(esperado);
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('%s fotos es un error de programación', (n) => {
    expect(() => estimarTokensLote(n)).toThrow();
  });
});

describe('puedeLlamar · tope de llamadas y de tokens (RH15-09)', () => {
  const lote = 3; // fotos
  const estimado = estimarTokensLote(lote);

  it('la primera llamada siempre cabe', () => {
    expect(puedeLlamar({ llamadas: 0, tokens: 0 }, lote)).toEqual({ permitido: true });
  });

  it('llamadas: con 5 hechas cabe la sexta; con 6 ya no', () => {
    expect(puedeLlamar({ llamadas: 5, tokens: 0 }, lote)).toEqual({ permitido: true });
    expect(puedeLlamar({ llamadas: 6, tokens: 0 }, lote)).toEqual({ permitido: false, motivo: 'tope_excedido' });
    expect(puedeLlamar({ llamadas: 7, tokens: 0 }, lote)).toEqual({ permitido: false, motivo: 'tope_excedido' });
  });

  it('tokens: justo en el tope cabe (≤); un token más, no', () => {
    const justo = LIMITES_REPORTE.maxTokensPorServicio - estimado;
    expect(puedeLlamar({ llamadas: 0, tokens: justo }, lote)).toEqual({ permitido: true });
    expect(puedeLlamar({ llamadas: 0, tokens: justo + 1 }, lote)).toEqual({ permitido: false, motivo: 'tope_excedido' });
  });

  it('un lote más grande consume más del cupo', () => {
    const tokens = LIMITES_REPORTE.maxTokensPorServicio - estimarTokensLote(3);
    expect(puedeLlamar({ llamadas: 0, tokens }, 3)).toEqual({ permitido: true });
    expect(puedeLlamar({ llamadas: 0, tokens }, 5)).toEqual({ permitido: false, motivo: 'tope_excedido' });
  });

  it('con otros límites (sobreescritos) usa esos', () => {
    const l = resolverLimites({ DANOS_MAX_LLAMADAS: '2', DANOS_MAX_TOKENS: '9000' });
    expect(puedeLlamar({ llamadas: 1, tokens: 0 }, 1, l)).toEqual({ permitido: true });
    expect(puedeLlamar({ llamadas: 2, tokens: 0 }, 1, l)).toEqual({ permitido: false, motivo: 'tope_excedido' });
    expect(puedeLlamar({ llamadas: 0, tokens: 5000 }, 1, l)).toEqual({ permitido: false, motivo: 'tope_excedido' });
  });

  it('un consumo que no es un número válido se trata como tope excedido (nunca como «hay cupo»)', () => {
    for (const c of [{ llamadas: Number.NaN, tokens: 0 }, { llamadas: 0, tokens: Number.NaN }, { llamadas: -1, tokens: 0 }, { llamadas: 0, tokens: -5 }]) {
      expect(puedeLlamar(c, lote)).toEqual({ permitido: false, motivo: 'tope_excedido' });
    }
  });
});

describe('plazoSinRespuestaVencido (RH15-38, «sin respuesta» se calcula al leer)', () => {
  const enviado = '2026-10-16T08:00:00.000Z';
  const despues = (ms: number) => new Date(Date.parse(enviado) + ms);
  const HORA = 3_600_000;

  it('23 h 59 min 59 s → todavía no', () => {
    expect(plazoSinRespuestaVencido(enviado, despues(24 * HORA - 1000))).toBe(false);
  });

  it('exactamente 24 h → sí (el borde ya cuenta)', () => {
    expect(plazoSinRespuestaVencido(enviado, despues(24 * HORA))).toBe(true);
  });

  it('más de 24 h → sí', () => {
    expect(plazoSinRespuestaVencido(enviado, despues(25 * HORA))).toBe(true);
  });

  it('acepta una fecha como Date o como texto ISO', () => {
    expect(plazoSinRespuestaVencido(new Date(enviado), despues(30 * HORA))).toBe(true);
  });

  it('con un instante anterior al envío (relojes desfasados) → no', () => {
    expect(plazoSinRespuestaVencido(enviado, despues(-5 * HORA))).toBe(false);
  });

  it('un valor que no es una fecha válida → no (nunca NaN ni un falso «sin respuesta»)', () => {
    expect(plazoSinRespuestaVencido('no es una fecha', despues(99 * HORA))).toBe(false);
    expect(plazoSinRespuestaVencido(null as unknown as string, despues(99 * HORA))).toBe(false);
    expect(plazoSinRespuestaVencido(enviado, new Date(Number.NaN))).toBe(false);
  });

  it('el plazo se puede cambiar', () => {
    expect(plazoSinRespuestaVencido(enviado, despues(2 * HORA), 2)).toBe(true);
    expect(plazoSinRespuestaVencido(enviado, despues(2 * HORA - 1), 2)).toBe(false);
  });
});

describe('resolverLimites · sobreescritura por entorno', () => {
  it('sin variables devuelve los valores por defecto', () => {
    expect(resolverLimites({})).toEqual(LIMITES_REPORTE);
  });

  it('una variable vacía o solo con espacios cuenta como no definida', () => {
    expect(resolverLimites({ DANOS_MAX_LLAMADAS: '', DANOS_MAX_TOKENS: '   ' })).toEqual(LIMITES_REPORTE);
  });

  it('sobreescribe solo lo que se define y quita espacios alrededor', () => {
    const l = resolverLimites({ DANOS_MAX_LLAMADAS: ' 4 ', DANOS_MAX_TOKENS: '30000', DANOS_MAX_RONDAS: '5', DANOS_TIMEOUT_MS: '45000' });
    expect(l.maxLlamadasPorServicio).toBe(4);
    expect(l.maxTokensPorServicio).toBe(30_000);
    expect(l.maxRondas).toBe(5);
    expect(l.timeoutLlamadaMs).toBe(45_000);
    expect(l.horasSinRespuesta).toBe(24);
    expect(l.leaseSegundos).toBe(300);
  });

  it('el resultado también queda congelado', () => {
    expect(Object.isFrozen(resolverLimites({ DANOS_MAX_LLAMADAS: '4' }))).toBe(true);
  });

  it.each([
    ['DANOS_MAX_LLAMADAS', 'abc'],
    ['DANOS_MAX_LLAMADAS', '0'],
    ['DANOS_MAX_LLAMADAS', '-1'],
    ['DANOS_MAX_LLAMADAS', '1.5'],
    ['DANOS_MAX_LLAMADAS', '1e3'],
    ['DANOS_MAX_LLAMADAS', '101'],
    ['DANOS_MAX_TOKENS', '0'],
    ['DANOS_MAX_TOKENS', '999'],
    ['DANOS_MAX_TOKENS', '1000001'],
    ['DANOS_MAX_RONDAS', '0'],
    ['DANOS_MAX_RONDAS', '11'],
    ['DANOS_TIMEOUT_MS', '999'],
    ['DANOS_TIMEOUT_MS', '90001'],
    ['DANOS_TIMEOUT_MS', 'rápido'],
  ])('%s=%j se rechaza', (nombre, valor) => {
    expect(() => resolverLimites({ [nombre]: valor })).toThrow(nombre);
  });

  it('el error nombra la variable pero NUNCA repite el valor recibido', () => {
    try {
      resolverLimites({ DANOS_MAX_TOKENS: 'valor-secreto-123' });
      throw new Error('debía fallar');
    } catch (e) {
      expect((e as Error).message).toContain('DANOS_MAX_TOKENS');
      expect((e as Error).message).not.toContain('valor-secreto-123');
    }
  });

  it('un tiempo por llamada que no deja al reclamo cubrir tres lotes se rechaza (90 000 ms es el máximo)', () => {
    expect(resolverLimites({ DANOS_TIMEOUT_MS: '90000' }).timeoutLlamadaMs).toBe(90_000);
    expect(() => resolverLimites({ DANOS_TIMEOUT_MS: '90001' })).toThrow('DANOS_TIMEOUT_MS');
  });
});
