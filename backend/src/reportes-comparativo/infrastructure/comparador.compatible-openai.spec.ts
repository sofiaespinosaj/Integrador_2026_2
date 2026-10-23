import { describe, expect, it, vi } from 'vitest';
import type { EntradaComparador } from '../application/comparador-estado-vehiculo.js';
import { LIMITES_COMPARATIVO, estimarTokensPar } from '../domain/limites.js';
import { PROMPT_COMPARATIVO, VERSION_PROMPT_COMPARATIVO } from '../domain/prompt-comparativo.js';
import { ComparadorCompatibleOpenAi, ESPERA_429_MAXIMA_MS, ESPERA_429_POR_DEFECTO_MS } from './comparador.compatible-openai.js';

// SIN red: todas las pruebas usan un cliente HTTP simulado. Los valores son inventados (nada de claves ni URL reales).
const LLAVE = 'llave-de-prueba-0000';
const BASE = 'https://proveedor.invalido.test/v1/';
const INICIAL = Buffer.from('imagen-inicial-xyz');
const FINAL = Buffer.from('imagen-final-abc');
const entrada: EntradaComparador = { par: { inicial: INICIAL, final: FINAL }, versionPrompt: VERSION_PROMPT_COMPARATIVO };

const cabeceras = (retryAfter?: string) => ({ get: (n: string) => (n.toLowerCase() === 'retry-after' ? (retryAfter ?? null) : null) });
const respuesta = (cuerpo: unknown, status = 200, retryAfter?: string) => ({ ok: status >= 200 && status < 300, status, headers: cabeceras(retryAfter), json: async () => cuerpo });
const buena = (contenido: string, usage?: unknown) => respuesta({ choices: [{ message: { content: contenido } }], ...(usage === undefined ? {} : { usage }) });

function armar(peticion: ReturnType<typeof vi.fn>, extra: Partial<ConstructorParameters<typeof ComparadorCompatibleOpenAi>[0]> = {}) {
  const logger = { warn: vi.fn() };
  const esperar = vi.fn(async () => undefined);
  const comparador = new ComparadorCompatibleOpenAi({ baseUrl: BASE, modelo: 'modelo-x', llave: LLAVE, proveedor: 'proveedor.invalido.test', ...extra }, peticion as never, logger, esperar);
  return { comparador, logger, esperar };
}

const todosLosLogs = (logger: { warn: ReturnType<typeof vi.fn> }) => logger.warn.mock.calls.map((c) => String(c[0])).join('\n');

describe('HU19 · comparador compatible con OpenAI (RH19-14 a RH19-16, CA 8)', () => {
  it('está activo y su identidad no lleva datos sensibles', () => {
    const { comparador } = armar(vi.fn());
    expect(comparador.activo).toBe(true);
    expect(comparador.identidad).toEqual({ proveedor: 'proveedor.invalido.test', modelo: 'modelo-x' });
  });

  it('manda POST a {base}/chat/completions con la llave solo en la cabecera de autorización', async () => {
    const peticion = vi.fn().mockResolvedValue(buena('{"diferencias":[]}'));
    await armar(peticion).comparador.comparar(entrada);
    const [url, init] = peticion.mock.calls[0]!;
    expect(url).toBe('https://proveedor.invalido.test/v1/chat/completions');
    expect(init.method).toBe('POST');
    expect(init.headers.authorization).toBe(`Bearer ${LLAVE}`);
    expect(String(init.body)).not.toContain(LLAVE);
  });

  it('el cuerpo contiene SOLO el prompt, «A», «B» y las dos imágenes (en ese orden)', async () => {
    const peticion = vi.fn().mockResolvedValue(buena('{"diferencias":[]}'));
    await armar(peticion).comparador.comparar(entrada);
    const cuerpo = JSON.parse(String(peticion.mock.calls[0]![1].body));
    expect(cuerpo.model).toBe('modelo-x');
    expect(cuerpo.temperature).toBe(0);
    expect(cuerpo.max_tokens).toBe(LIMITES_COMPARATIVO.tokensMaxDeSalida);
    expect(cuerpo.messages).toHaveLength(2);
    expect(cuerpo.messages[0]).toEqual({ role: 'system', content: PROMPT_COMPARATIVO });
    expect(cuerpo.messages[1].role).toBe('user');
    expect(cuerpo.messages[1].content).toEqual([
      { type: 'text', text: 'A' },
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${INICIAL.toString('base64')}` } },
      { type: 'text', text: 'B' },
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${FINAL.toString('base64')}` } },
    ]);
    expect(Object.keys(cuerpo).sort()).toEqual(['max_tokens', 'messages', 'model', 'temperature']);
  });

  it('el cuerpo no tiene ids, rutas, ángulos en texto, placa ni datos del cliente (solo hay dos textos en el usuario)', async () => {
    const peticion = vi.fn().mockResolvedValue(buena('{"diferencias":[]}'));
    await armar(peticion).comparador.comparar(entrada);
    const usuario = JSON.parse(String(peticion.mock.calls[0]![1].body)).messages[1].content as Array<{ type: string; text?: string }>;
    expect(usuario.filter((p) => p.type === 'text').map((p) => p.text)).toEqual(['A', 'B']);
    const crudo = String(peticion.mock.calls[0]![1].body);
    expect(crudo).not.toMatch(/inspeccion|servicio|cliente|placa|\.jpg|[0-9a-f]{8}-[0-9a-f]{4}-/i);
  });

  it('devuelve el texto crudo y los tokens que informa el proveedor (más los de entrada si son coherentes)', async () => {
    const peticion = vi.fn().mockResolvedValue(buena('{"diferencias":[]}', { total_tokens: 3210, prompt_tokens: 3000 }));
    expect(await armar(peticion).comparador.comparar(entrada)).toEqual({ ok: true, textoRespuesta: '{"diferencias":[]}', tokens: 3210, tokensPrompt: 3000 });
  });

  it('sin consumo informado cuenta el PEOR CASO del par (nunca cero)', async () => {
    const peticion = vi.fn().mockResolvedValue(buena('{"diferencias":[]}'));
    const r = await armar(peticion).comparador.comparar(entrada);
    expect(r).toMatchObject({ ok: true, tokens: estimarTokensPar() });
    expect(r.ok && r.tokensPrompt).toBeFalsy();
  });

  it('descarta tokens de entrada incoherentes (negativos, decimales, mayores que el total)', async () => {
    for (const prompt of [-1, 1.5, 99_999, 'x']) {
      const peticion = vi.fn().mockResolvedValue(buena('{}', { total_tokens: 10, prompt_tokens: prompt }));
      const r = await armar(peticion).comparador.comparar(entrada);
      expect(r).toEqual({ ok: true, textoRespuesta: '{}', tokens: 10 });
    }
  });

  it('un par con una imagen vacía no llama a nadie', async () => {
    const peticion = vi.fn();
    expect(await armar(peticion).comparador.comparar({ ...entrada, par: { inicial: Buffer.alloc(0), final: FINAL } })).toEqual({ ok: false, causa: 'error_proveedor' });
    expect(peticion).not.toHaveBeenCalled();
  });

  describe('429', () => {
    it('espera el Retry-After corto y reintenta UNA vez', async () => {
      const peticion = vi.fn().mockResolvedValueOnce(respuesta({}, 429, '3')).mockResolvedValueOnce(buena('{"diferencias":[]}'));
      const { comparador, esperar, logger } = armar(peticion);
      expect((await comparador.comparar(entrada)).ok).toBe(true);
      expect(esperar).toHaveBeenCalledExactlyOnceWith(3000);
      expect(peticion).toHaveBeenCalledTimes(2);
      expect(todosLosLogs(logger)).toBe('COMPARADOR_LIMITE_TASA reintento=si');
    });

    it('sin Retry-After válido usa la espera por defecto', async () => {
      for (const raro of [undefined, 'mañana', '-5', '1e3', 'Wed, 21 Oct 2026 07:28:00 GMT']) {
        const peticion = vi.fn().mockResolvedValueOnce(respuesta({}, 429, raro)).mockResolvedValueOnce(buena('{}'));
        const { comparador, esperar } = armar(peticion);
        await comparador.comparar(entrada);
        expect(esperar).toHaveBeenCalledWith(ESPERA_429_POR_DEFECTO_MS);
      }
    });

    it('si pide esperar más que el tope, NO espera: falla con limite_tasa para que el procesador reintente', async () => {
      const peticion = vi.fn().mockResolvedValue(respuesta({}, 429, String(ESPERA_429_MAXIMA_MS / 1000 + 1)));
      const { comparador, esperar } = armar(peticion);
      expect(await comparador.comparar(entrada)).toEqual({ ok: false, causa: 'limite_tasa' });
      expect(esperar).not.toHaveBeenCalled();
      expect(peticion).toHaveBeenCalledTimes(1);
    });

    it('un segundo 429 termina (nunca un bucle)', async () => {
      const peticion = vi.fn().mockResolvedValue(respuesta({}, 429, '1'));
      const { comparador } = armar(peticion);
      expect(await comparador.comparar(entrada)).toEqual({ ok: false, causa: 'limite_tasa' });
      expect(peticion).toHaveBeenCalledTimes(2);
    });
  });

  it('un estado HTTP de error es error_proveedor y el log lleva solo el código y el estado', async () => {
    const peticion = vi.fn().mockResolvedValue(respuesta({ error: 'detalle secreto del proveedor' }, 503));
    const { comparador, logger } = armar(peticion);
    expect(await comparador.comparar(entrada)).toEqual({ ok: false, causa: 'error_proveedor' });
    expect(todosLosLogs(logger)).toBe('COMPARADOR_NO_DISPONIBLE http=503');
  });

  it('una respuesta que no es JSON es error_proveedor', async () => {
    const peticion = vi.fn().mockResolvedValue({ ok: true, status: 200, headers: cabeceras(), json: async () => { throw new Error('no json'); } });
    const { comparador, logger } = armar(peticion);
    expect(await comparador.comparar(entrada)).toEqual({ ok: false, causa: 'error_proveedor' });
    expect(todosLosLogs(logger)).toBe('COMPARADOR_RESPUESTA_ILEGIBLE');
  });

  it('una respuesta sin contenido es respuesta_vacia y conserva los tokens informados', async () => {
    for (const cuerpo of [{}, { choices: [] }, { choices: [{ message: {} }] }, { choices: [{ message: { content: '   ' } }] }, { choices: [{ message: { content: 5 } }] }, null, 'texto']) {
      const { comparador } = armar(vi.fn().mockResolvedValue(respuesta(cuerpo)));
      expect(await comparador.comparar(entrada)).toEqual({ ok: false, causa: 'respuesta_vacia' });
    }
    const { comparador } = armar(vi.fn().mockResolvedValue(respuesta({ choices: [], usage: { total_tokens: 77.9 } })));
    expect(await comparador.comparar(entrada)).toEqual({ ok: false, causa: 'respuesta_vacia', tokens: 77 });
  });

  it('un fallo de red es error_proveedor y no filtra el mensaje del error', async () => {
    const peticion = vi.fn().mockRejectedValue(new Error(`fallo con ${LLAVE} y ${BASE}`));
    const { comparador, logger } = armar(peticion);
    expect(await comparador.comparar(entrada)).toEqual({ ok: false, causa: 'error_proveedor' });
    expect(todosLosLogs(logger)).toBe('COMPARADOR_NO_DISPONIBLE');
  });

  it('el tiempo agotado aborta la petición y responde tiempo_agotado', async () => {
    const peticion = vi.fn((_u: string, init: RequestInit) => new Promise((_res, rej) => init.signal!.addEventListener('abort', () => rej(new Error('abortado')))));
    const { comparador, logger } = armar(peticion as never, { limites: { ...LIMITES_COMPARATIVO, timeoutLlamadaMs: 20 } });
    expect(await comparador.comparar(entrada)).toEqual({ ok: false, causa: 'tiempo_agotado' });
    expect(todosLosLogs(logger)).toBe('COMPARADOR_TIEMPO_AGOTADO');
  });

  it('NINGÚN log contiene la llave, la URL, las imágenes ni la respuesta del modelo', async () => {
    const respuestas = [buena('texto secreto del modelo'), respuesta({}, 500), respuesta({}, 429, '99'), respuesta({ choices: [] })];
    for (const r of respuestas) {
      const { comparador, logger } = armar(vi.fn().mockResolvedValue(r));
      await comparador.comparar(entrada);
      const logs = todosLosLogs(logger);
      for (const secreto of [LLAVE, 'proveedor.invalido.test', 'texto secreto', INICIAL.toString('base64'), FINAL.toString('base64')]) expect(logs).not.toContain(secreto);
      expect(logs).toMatch(/^(COMPARADOR_[A-Z_]+( http=\d+| reintento=si)?)?$/);
    }
  });

  it('ninguna prueba hace red: el cliente por defecto no se usa aquí', () => {
    expect(() => new ComparadorCompatibleOpenAi({ baseUrl: BASE, modelo: 'm', llave: LLAVE })).not.toThrow();
  });
});
