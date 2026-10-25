import { describe, expect, it } from 'vitest';
import type { EntradaComparador } from '../application/comparador-estado-vehiculo.js';
import { ComparadorSimulado, SALIDA_SIN_DIFERENCIAS } from './comparador.simulado.js';

const entrada = (a = 'A', b = 'B'): EntradaComparador => ({ par: { inicial: Buffer.from(a), final: Buffer.from(b) }, versionPrompt: 'comparativo-v1' });

describe('HU19 · comparador simulado', () => {
  it('sin programación responde «cero diferencias»', async () => {
    const c = new ComparadorSimulado();
    expect(await c.comparar(entrada())).toEqual(SALIDA_SIN_DIFERENCIAS);
  });

  it('consume la lista en orden y repite la última', async () => {
    const c = new ComparadorSimulado([
      { ok: true, textoRespuesta: '1', tokens: 1 },
      { ok: false, causa: 'tiempo_agotado' },
    ]);
    expect((await c.comparar(entrada())).ok).toBe(true);
    expect(await c.comparar(entrada())).toEqual({ ok: false, causa: 'tiempo_agotado' });
    expect(await c.comparar(entrada())).toEqual({ ok: false, causa: 'tiempo_agotado' });
    expect(c.llamadas).toHaveLength(3);
  });

  it('una función decide por el contenido del par y recibe el número de llamada', async () => {
    const c = new ComparadorSimulado((e, n) => ({ ok: true, textoRespuesta: `${e.par.final.toString()}#${n}`, tokens: 1 }));
    expect(await c.comparar(entrada('x', 'rayado'))).toMatchObject({ textoRespuesta: 'rayado#0' });
    expect(await c.comparar(entrada('x', 'limpio'))).toMatchObject({ textoRespuesta: 'limpio#1' });
  });

  it('inactivo responde «apagado» y NO registra ninguna llamada', async () => {
    const c = new ComparadorSimulado([{ ok: true, textoRespuesta: 'x', tokens: 1 }], false);
    expect(c.activo).toBe(false);
    expect(await c.comparar(entrada())).toEqual({ ok: false, causa: 'apagado' });
    expect(c.llamadas).toHaveLength(0);
  });

  it('su identidad es simulada: nunca parece un proveedor real', () => {
    expect(new ComparadorSimulado().identidad).toEqual({ proveedor: 'simulado', modelo: 'simulado' });
  });
});
