import { describe, expect, it } from 'vitest';
import { ANGULOS_COMPARATIVO } from './angulos.js';
import { LIMITES_COMPARATIVO, estimarTokensPar, plazoSinRespuestaVencido, puedeLlamar, resolverLimitesComparativo } from './limites.js';

describe('HU19 · límites propios del comparativo (RH19-18, CA 6)', () => {
  it('tiene los valores por defecto del diseño y está congelado', () => {
    expect(LIMITES_COMPARATIVO).toMatchObject({
      maxLlamadasPorServicio: 20, maxTokensPorServicio: 90_000, tokensPorImagen: 1024, tokensDelPrompt: 700, tokensMaxDeSalida: 1500,
      maxIntentos: 3, leaseSegundos: 300, timeoutLlamadaMs: 60_000, concurrenciaMaxima: 2, horasSinRespuesta: 24,
    });
    expect(Object.isFrozen(LIMITES_COMPARATIVO)).toBe(true);
  });

  it('el peor caso por par son dos imágenes más el prompt y la salida máxima', () => {
    expect(estimarTokensPar()).toBe(2 * 1024 + 700 + 1500);
  });

  it('toda la plantilla en pares cabe en los topes por defecto (13 pares < 90 000 tokens y < 20 llamadas)', () => {
    const pares = ANGULOS_COMPARATIVO.length;
    expect(pares * estimarTokensPar()).toBeLessThan(LIMITES_COMPARATIVO.maxTokensPorServicio);
    expect(pares).toBeLessThan(LIMITES_COMPARATIVO.maxLlamadasPorServicio);
  });

  describe('puedeLlamar', () => {
    it('permite mientras quepan la llamada y el peor caso', () => {
      expect(puedeLlamar({ llamadas: 0, tokens: 0 })).toEqual({ permitido: true });
      expect(puedeLlamar({ llamadas: 19, tokens: 90_000 - estimarTokensPar() })).toEqual({ permitido: true });
    });

    it('niega al pasar el tope de llamadas o el de tokens (borde exacto incluido)', () => {
      expect(puedeLlamar({ llamadas: 20, tokens: 0 })).toEqual({ permitido: false, motivo: 'tope_excedido' });
      expect(puedeLlamar({ llamadas: 0, tokens: 90_000 - estimarTokensPar() + 1 })).toEqual({ permitido: false, motivo: 'tope_excedido' });
    });

    it('un consumo que no es un número válido NUNCA se trata como «hay cupo»', () => {
      for (const malo of [Number.NaN, -1, Number.POSITIVE_INFINITY, undefined as unknown as number, '5' as unknown as number]) {
        expect(puedeLlamar({ llamadas: malo, tokens: 0 }).permitido).toBe(false);
        expect(puedeLlamar({ llamadas: 0, tokens: malo }).permitido).toBe(false);
      }
    });
  });

  describe('resolverLimitesComparativo (COMPARATIVO_*)', () => {
    it('sin variables, o vacías, deja los valores por defecto', () => {
      expect(resolverLimitesComparativo({})).toEqual(LIMITES_COMPARATIVO);
      expect(resolverLimitesComparativo({ COMPARATIVO_MAX_LLAMADAS: '', COMPARATIVO_MAX_TOKENS: '  ' })).toEqual(LIMITES_COMPARATIVO);
    });

    it('lee los topes y el tiempo por llamada de DANOS_TIMEOUT_MS', () => {
      const l = resolverLimitesComparativo({ COMPARATIVO_MAX_LLAMADAS: '30', COMPARATIVO_MAX_TOKENS: '120000', DANOS_TIMEOUT_MS: '90000' });
      expect(l.maxLlamadasPorServicio).toBe(30);
      expect(l.maxTokensPorServicio).toBe(120_000);
      expect(l.timeoutLlamadaMs).toBe(90_000);
    });

    it('acepta los extremos de cada rango', () => {
      expect(resolverLimitesComparativo({ COMPARATIVO_MAX_LLAMADAS: '1' }).maxLlamadasPorServicio).toBe(1);
      expect(resolverLimitesComparativo({ COMPARATIVO_MAX_LLAMADAS: '100' }).maxLlamadasPorServicio).toBe(100);
      expect(resolverLimitesComparativo({ COMPARATIVO_MAX_TOKENS: '1000' }).maxTokensPorServicio).toBe(1000);
      expect(resolverLimitesComparativo({ COMPARATIVO_MAX_TOKENS: '1000000' }).maxTokensPorServicio).toBe(1_000_000);
      expect(resolverLimitesComparativo({ DANOS_TIMEOUT_MS: '1000' }).timeoutLlamadaMs).toBe(1000);
    });

    it('un valor inválido detiene el arranque NOMBRANDO la variable y sin repetir el valor', () => {
      const casos: Array<[string, string]> = [
        ['COMPARATIVO_MAX_LLAMADAS', '0'], ['COMPARATIVO_MAX_LLAMADAS', '101'], ['COMPARATIVO_MAX_LLAMADAS', '3.5'], ['COMPARATIVO_MAX_LLAMADAS', 'abc'],
        ['COMPARATIVO_MAX_TOKENS', '999'], ['COMPARATIVO_MAX_TOKENS', '1000001'], ['COMPARATIVO_MAX_TOKENS', '-5'],
        ['DANOS_TIMEOUT_MS', '999'], ['DANOS_TIMEOUT_MS', '90001'], ['DANOS_TIMEOUT_MS', '1e4'],
      ];
      for (const [variable, valor] of casos) {
        let mensaje = '';
        try {
          resolverLimitesComparativo({ [variable]: valor });
        } catch (e) {
          mensaje = (e as Error).message;
        }
        // Forma fija: nombra la variable y el rango permitido, nunca el valor recibido.
        expect(mensaje, `${variable}=${valor}`).toBe(`${variable} no es válida: debe ser un entero entre ${mensaje.match(/entre (\d+) y (\d+)$/)?.[1]} y ${mensaje.match(/entre (\d+) y (\d+)$/)?.[2]}`);
      }
    });

    it('devuelve un objeto congelado', () => {
      expect(Object.isFrozen(resolverLimitesComparativo({}))).toBe(true);
    });
  });

  describe('plazoSinRespuestaVencido (24 h, se calcula al leer)', () => {
    const base = new Date('2026-10-23T10:00:00.000Z');

    it('el borde exacto ya cuenta', () => {
      expect(plazoSinRespuestaVencido(base, new Date(base.getTime() + 24 * 3_600_000 - 1))).toBe(false);
      expect(plazoSinRespuestaVencido(base, new Date(base.getTime() + 24 * 3_600_000))).toBe(true);
    });

    it('acepta fecha como texto y una fecha inválida nunca es «sin respuesta»', () => {
      expect(plazoSinRespuestaVencido(base.toISOString(), new Date(base.getTime() + 25 * 3_600_000))).toBe(true);
      expect(plazoSinRespuestaVencido('no es fecha', new Date())).toBe(false);
      expect(plazoSinRespuestaVencido(null as unknown as Date, new Date())).toBe(false);
    });
  });
});
