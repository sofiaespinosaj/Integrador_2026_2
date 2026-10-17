import { LIMITES_REPORTE } from '../domain/limites.js';
import { DetectorDanosCompatibleOpenAi } from './detector-danos.compatible-openai.js';
import { DetectorDanosSimulado } from './detector-danos.simulado.js';
import { crearConfiguracionDanos } from './configuracion-danos.js';

// HU15 · T26 · RH15-10, RH15-53, RNF-04. La IA va APAGADA por defecto: solo se enciende con DANOS_IA_ACTIVA=true Y las tres VISION_* completas y
// válidas. Cualquier otra cosa deja el detector apagado (todo reporte nace manual y no se manda ninguna foto a nadie). Aquí los valores son de
// juguete: ni llave real ni proveedor real.
const LLAVE = 'llave-de-juguete-123';
const BASE = 'https://proveedor.invalido/v1';
const MODELO = 'modelo-de-juguete';
const COMPLETO = { DANOS_IA_ACTIVA: 'true', VISION_BASE_URL: BASE, VISION_MODEL: MODELO, VISION_API_KEY: LLAVE };

function crear(env: Record<string, string | undefined>) {
  const mensajes: string[] = [];
  const config = crearConfiguracionDanos(env, { logger: { warn: (m: string) => mensajes.push(m) } });
  return { config, mensajes };
}

describe('crearConfiguracionDanos · apagada por defecto', () => {
  it('sin ninguna variable: detector APAGADO (simulado y no activo), sin avisos y con los límites por defecto', () => {
    const { config, mensajes } = crear({});
    expect(config.estado).toBe('apagado');
    expect(config.detector).toBeInstanceOf(DetectorDanosSimulado);
    expect(config.detector.activo).toBe(false);
    expect(config.limites).toEqual(LIMITES_REPORTE);
    expect(config.alertaMensualUsd).toBeUndefined();
    expect(config.precioUsdPorMillon).toBeUndefined();
    expect(mensajes).toEqual([]);
  });

  it('con las tres VISION_* pero SIN DANOS_IA_ACTIVA sigue apagado (VISION_* es de la HU13 y no enciende esto)', () => {
    const { config } = crear({ VISION_BASE_URL: BASE, VISION_MODEL: MODELO, VISION_API_KEY: LLAVE });
    expect(config.estado).toBe('apagado');
    expect(config.detector.activo).toBe(false);
  });

  it('VISION_ACTIVA no interviene: ni la enciende ni la apaga', () => {
    expect(crear({ ...COMPLETO, VISION_ACTIVA: 'false' }).config.detector.activo).toBe(true);
    expect(crear({ VISION_BASE_URL: BASE, VISION_MODEL: MODELO, VISION_API_KEY: LLAVE, VISION_ACTIVA: 'true' }).config.detector.activo).toBe(false);
  });

  it.each(['', ' ', 'false', '0', '1', 'yes', 'si', 'activo', 'truee'])('DANOS_IA_ACTIVA=%j no la enciende', (valor) => {
    const { config, mensajes } = crear({ ...COMPLETO, DANOS_IA_ACTIVA: valor });
    expect(config.detector.activo).toBe(false);
    expect(config.estado).toBe('apagado');
    expect(mensajes).toEqual([]);
  });
});

describe('crearConfiguracionDanos · encendida', () => {
  it('con DANOS_IA_ACTIVA=true y las tres VISION_* válidas: detector compatible con OpenAI ACTIVO, identificado por el modelo y el anfitrión', () => {
    const { config, mensajes } = crear(COMPLETO);
    expect(config.estado).toBe('activo');
    expect(config.detector).toBeInstanceOf(DetectorDanosCompatibleOpenAi);
    expect(config.detector.activo).toBe(true);
    expect(config.detector.identidad).toEqual({ proveedor: 'proveedor.invalido', modelo: MODELO });
    expect(mensajes).toEqual([]);
  });

  it.each(['true', 'TRUE', ' True '])('acepta %j (sin importar mayúsculas ni espacios)', (valor) => {
    expect(crear({ ...COMPLETO, DANOS_IA_ACTIVA: valor }).config.detector.activo).toBe(true);
  });

  it('el detector creado usa la URL, el modelo y la llave configurados y los límites resueltos', async () => {
    const peticiones: Array<{ url: string; init: RequestInit }> = [];
    const respuesta = { ok: true, status: 200, headers: new Headers(), json: async () => ({ choices: [{ message: { content: '{"hallazgos":[]}' } }], usage: { total_tokens: 5 } }) };
    const config = crearConfiguracionDanos(
      { ...COMPLETO, DANOS_TIMEOUT_MS: '30000' },
      { logger: { warn: () => undefined }, peticion: (async (url: string, init: RequestInit) => { peticiones.push({ url, init }); return respuesta; }) as never },
    );
    const r = await config.detector.detectar({ versionPrompt: 'danos-v1', lote: [{ alias: 'F1', angulo: 'frontal', jpeg: Buffer.from('x') }] });
    expect(r).toEqual({ ok: true, textoRespuesta: '{"hallazgos":[]}', tokens: 5 });
    expect(peticiones[0]!.url).toBe('https://proveedor.invalido/v1/chat/completions');
    expect((peticiones[0]!.init.headers as Record<string, string>).authorization).toBe(`Bearer ${LLAVE}`);
    expect(JSON.parse(peticiones[0]!.init.body as string).model).toBe(MODELO);
    expect(config.limites.timeoutLlamadaMs).toBe(30_000);
  });
});

describe('crearConfiguracionDanos · configuración incompleta o inválida → apagado (nunca a medias)', () => {
  it.each(['VISION_BASE_URL', 'VISION_MODEL', 'VISION_API_KEY'])('falta %s → apagado y un aviso que NOMBRA la variable', (variable) => {
    for (const valor of [undefined, '', '   ']) {
      const { config, mensajes } = crear({ ...COMPLETO, [variable]: valor });
      expect(config.estado).toBe('apagado');
      expect(config.detector.activo).toBe(false);
      expect(mensajes).toEqual([`DANOS_IA_CONFIG_INCOMPLETA falta=${variable}`]);
    }
  });

  it('faltan varias: el aviso las nombra todas', () => {
    const { mensajes } = crear({ DANOS_IA_ACTIVA: 'true' });
    expect(mensajes).toEqual(['DANOS_IA_CONFIG_INCOMPLETA falta=VISION_BASE_URL,VISION_MODEL,VISION_API_KEY']);
  });

  it.each([
    ['http sin cifrar', 'http://proveedor.invalido/v1'],
    ['otro protocolo', 'ftp://proveedor.invalido/v1'],
    ['no es una URL', 'proveedor sin protocolo'],
    ['con credenciales dentro', 'https://usuario:clave@proveedor.invalido/v1'],
  ])('VISION_BASE_URL %s → apagado, aviso sin repetir el valor', (_n, base) => {
    const { config, mensajes } = crear({ ...COMPLETO, VISION_BASE_URL: base });
    expect(config.estado).toBe('apagado');
    expect(config.detector.activo).toBe(false);
    expect(mensajes).toEqual(['DANOS_IA_CONFIG_INVALIDA variable=VISION_BASE_URL']);
  });

  it('ningún aviso contiene la llave, la URL ni el modelo', () => {
    const casos = [{ ...COMPLETO, VISION_MODEL: '' }, { ...COMPLETO, VISION_BASE_URL: 'http://x.invalido' }, { DANOS_IA_ACTIVA: 'true', VISION_API_KEY: LLAVE }];
    for (const env of casos) {
      const todo = crear(env).mensajes.join('\n');
      expect(todo).not.toContain(LLAVE);
      expect(todo).not.toContain('invalido');
      expect(todo).not.toContain(MODELO);
    }
  });
});

describe('crearConfiguracionDanos · límites por entorno (DANOS_*)', () => {
  it('los valores válidos se aplican', () => {
    const { config } = crear({ DANOS_MAX_LLAMADAS: '4', DANOS_MAX_TOKENS: '20000', DANOS_MAX_RONDAS: '2', DANOS_TIMEOUT_MS: '45000' });
    expect(config.limites).toMatchObject({ maxLlamadasPorServicio: 4, maxTokensPorServicio: 20_000, maxRondas: 2, timeoutLlamadaMs: 45_000 });
  });

  it('un valor absurdo detiene el arranque NOMBRANDO la variable y sin repetir el valor', () => {
    expect(() => crear({ DANOS_MAX_TOKENS: 'muchos-secretos' })).toThrow(/DANOS_MAX_TOKENS/);
    try {
      crear({ DANOS_MAX_TOKENS: 'muchos-secretos' });
    } catch (e) {
      expect((e as Error).message).not.toContain('muchos-secretos');
    }
  });

  it('aun con la IA apagada se validan (un error de configuración no se esconde)', () => {
    expect(() => crear({ DANOS_MAX_LLAMADAS: '0' })).toThrow(/DANOS_MAX_LLAMADAS/);
  });
});

describe('crearConfiguracionDanos · alerta mensual (RH15-10)', () => {
  it('sin ninguna de las dos variables no hay alerta (y no se avisa: es el valor por defecto)', () => {
    const { config, mensajes } = crear({});
    expect(config.alertaMensualUsd).toBeUndefined();
    expect(mensajes).toEqual([]);
  });

  it('con AMBAS, el precio por millón de tokens y el umbral en dólares se leen como números', () => {
    const { config } = crear({ DANOS_PRECIO_USD_POR_MILLON: '0.55', DANOS_ALERTA_MENSUAL_USD: '12.5' });
    expect(config.precioUsdPorMillon).toBe(0.55);
    expect(config.alertaMensualUsd).toBe(12.5);
  });

  it.each([
    ['DANOS_PRECIO_USD_POR_MILLON', { DANOS_PRECIO_USD_POR_MILLON: '0.55' }, 'DANOS_ALERTA_MENSUAL_USD'],
    ['DANOS_ALERTA_MENSUAL_USD', { DANOS_ALERTA_MENSUAL_USD: '12.5' }, 'DANOS_PRECIO_USD_POR_MILLON'],
  ])('solo %s: no hay alerta y se avisa con un código que nombra lo que falta', (_n, env, falta) => {
    const { config, mensajes } = crear(env);
    expect(config.alertaMensualUsd).toBeUndefined();
    expect(config.precioUsdPorMillon).toBeUndefined();
    expect(mensajes).toEqual([`DANOS_ALERTA_MENSUAL_INCOMPLETA falta=${falta}`]);
  });

  it.each(['0', '-1', 'abc', '1e3', 'NaN', 'Infinity', '1,5', '9999999'])('el valor %j es inválido: detiene el arranque nombrando la variable, sin repetirlo', (valor) => {
    for (const variable of ['DANOS_PRECIO_USD_POR_MILLON', 'DANOS_ALERTA_MENSUAL_USD']) {
      const otra = variable === 'DANOS_PRECIO_USD_POR_MILLON' ? { DANOS_ALERTA_MENSUAL_USD: '5' } : { DANOS_PRECIO_USD_POR_MILLON: '1' };
      let error: Error | undefined;
      try {
        crear({ ...otra, [variable]: valor });
      } catch (e) {
        error = e as Error;
      }
      expect(error?.message, `${variable}=${valor}`).toContain(variable);
      expect(error?.message).not.toContain(`=${valor}`);
    }
  });
});
