import type { EntradaDetector } from '../application/detector-danos.js';
import { DetectorDanosSimulado } from './detector-danos.simulado.js';

// HU15 · T09 · RH15-12, RH15-58. El detector SIMULADO es el adaptador de las pruebas y de la entrega 1: respuestas guardadas por código, sin
// red ni proveedor. Registra qué se le pidió (alias y ángulos) pero NUNCA el contenido de las fotos.
const entrada = (n = 2): EntradaDetector => ({
  versionPrompt: 'danos-test',
  lote: Array.from({ length: n }, (_v, i) => ({ alias: `F${i + 1}`, angulo: i === 0 ? 'frontal' : 'trasera', jpeg: Buffer.from('contenido-secreto-de-la-foto') })),
});
const OK = (texto: string, tokens = 10) => ({ ok: true as const, textoRespuesta: texto, tokens });
const FALLO = { ok: false as const, causa: 'error_proveedor' as const };

describe('DetectorDanosSimulado', () => {
  it('sin guion responde «sin daños» (un resultado válido) y está activo', async () => {
    const d = new DetectorDanosSimulado();
    expect(d.activo).toBe(true);
    expect(d.identidad).toEqual({ proveedor: 'simulado', modelo: 'simulado-v1' });
    const r = await d.detectar(entrada());
    expect(r).toEqual({ ok: true, textoRespuesta: '{"hallazgos":[]}', tokens: 1000 });
  });

  it('con un arreglo responde en orden y repite la última respuesta cuando se acaba', async () => {
    const d = new DetectorDanosSimulado([OK('uno'), FALLO]);
    expect((await d.detectar(entrada())).ok).toBe(true);
    expect(await d.detectar(entrada())).toEqual(FALLO);
    expect(await d.detectar(entrada())).toEqual(FALLO);
  });

  it('con una función recibe la entrada y el número de llamada (desde 0), y puede ser asíncrona', async () => {
    const d = new DetectorDanosSimulado(async (e, n) => OK(`${e.lote.length}-${n}`));
    expect(await d.detectar(entrada(3))).toMatchObject({ textoRespuesta: '3-0' });
    expect(await d.detectar(entrada(1))).toMatchObject({ textoRespuesta: '1-1' });
  });

  it('puede crearse apagado (activo = false)', () => {
    expect(new DetectorDanosSimulado([], false).activo).toBe(false);
  });

  it('registra alias, ángulos y versión del prompt de cada llamada, y NUNCA el contenido de las fotos', async () => {
    const d = new DetectorDanosSimulado();
    await d.detectar(entrada());
    expect(d.llamadas).toEqual([{ aliases: ['F1', 'F2'], angulos: ['frontal', 'trasera'], versionPrompt: 'danos-test' }]);
    expect(JSON.stringify(d.llamadas)).not.toContain('secreto');
  });

  it('una llamada que lanza una excepción también queda registrada', async () => {
    const d = new DetectorDanosSimulado(() => {
      throw new Error('boom');
    });
    await expect(d.detectar(entrada())).rejects.toThrow('boom');
    expect(d.llamadas).toHaveLength(1);
  });
});
