import { describe, expect, it, vi } from 'vitest';
import { LIMITES_COMPARATIVO } from '../domain/limites.js';
import { VERSION_PROMPT_COMPARATIVO } from '../domain/prompt-comparativo.js';
import { ComparadorCompatibleOpenAi } from './comparador.compatible-openai.js';
import { crearConfiguracionComparativo, VARIABLES_COMPARATIVO } from './configuracion-comparativo.js';

// Valores inventados: nada real.
const LLAVE = 'llave-inventada-1234';
const CLIENTE = '11111111-1111-4111-8111-111111111111';
const OTRO = '22222222-2222-4222-8222-222222222222';
const TODO = {
  DANOS_IA_ACTIVA: 'true',
  COMPARATIVO_IA_ACTIVA: 'true',
  COMPARATIVO_PROMPT_CALIBRADO: VERSION_PROMPT_COMPARATIVO,
  VISION_BASE_URL: 'https://proveedor.invalido.test/v1',
  VISION_MODEL: 'modelo-x',
  VISION_API_KEY: LLAVE,
} as const;

const crear = (env: Record<string, string | undefined>) => {
  const logger = { warn: vi.fn() };
  const config = crearConfiguracionComparativo(env, { logger });
  return { config, logger, avisos: logger.warn.mock.calls.map((c) => String(c[0])) };
};

describe('HU19 · activación del comparador (RH19-30, RH19-31, CA 4)', () => {
  it('sin ninguna variable está APAGADO, sin avisos y sin proveedor', () => {
    const { config, avisos } = crear({});
    expect(config.estado).toBe('apagado');
    expect(config.comparador.activo).toBe(false);
    expect(config.limites).toEqual(LIMITES_COMPARATIVO);
    expect(avisos).toEqual([]);
  });

  it('con todo lo necesario está ACTIVO con el adaptador real y el host como proveedor', () => {
    const { config, avisos } = crear(TODO);
    expect(config.estado).toBe('activo');
    expect(config.comparador).toBeInstanceOf(ComparadorCompatibleOpenAi);
    expect(config.comparador.identidad).toEqual({ proveedor: 'proveedor.invalido.test', modelo: 'modelo-x' });
    expect(avisos).toEqual([]);
  });

  it('las 16 combinaciones de los cuatro interruptores: solo está activo cuando se cumplen TODOS', () => {
    const interruptores: Array<[string, Record<string, string>]> = [
      ['DANOS_IA_ACTIVA', { DANOS_IA_ACTIVA: 'true' }],
      ['COMPARATIVO_IA_ACTIVA', { COMPARATIVO_IA_ACTIVA: 'true' }],
      ['VISION', { VISION_BASE_URL: TODO.VISION_BASE_URL, VISION_MODEL: TODO.VISION_MODEL, VISION_API_KEY: TODO.VISION_API_KEY }],
      ['CALIBRADO', { COMPARATIVO_PROMPT_CALIBRADO: VERSION_PROMPT_COMPARATIVO }],
    ];
    for (let mascara = 0; mascara < 16; mascara++) {
      const env = interruptores.reduce((acc, [, vars], i) => ((mascara >> i) & 1 ? { ...acc, ...vars } : acc), {} as Record<string, string>);
      expect(crear(env).config.comparador.activo, `máscara ${mascara}`).toBe(mascara === 15);
    }
  });

  it('DANOS_IA_ACTIVA y COMPARATIVO_IA_ACTIVA solo valen con «true» (sin distinguir mayúsculas)', () => {
    for (const valor of ['TRUE', ' True ']) expect(crear({ ...TODO, DANOS_IA_ACTIVA: valor, COMPARATIVO_IA_ACTIVA: valor }).config.estado).toBe('activo');
    for (const valor of ['1', 'yes', 'si', 'false', '']) {
      expect(crear({ ...TODO, COMPARATIVO_IA_ACTIVA: valor }).config.estado, valor).toBe('apagado');
      expect(crear({ ...TODO, DANOS_IA_ACTIVA: valor }).config.estado, valor).toBe('apagado');
    }
  });

  it('encender la IA de HU15 no enciende esta: sin COMPARATIVO_IA_ACTIVA queda apagada', () => {
    const { COMPARATIVO_IA_ACTIVA: _quitada, ...sinElla } = TODO;
    expect(crear(sinElla).config.estado).toBe('apagado');
  });

  it('con variables VISION_* incompletas queda apagada y el aviso nombra las que faltan (no valores)', () => {
    const { config, avisos } = crear({ ...TODO, VISION_MODEL: '', VISION_API_KEY: undefined });
    expect(config.estado).toBe('apagado');
    expect(avisos).toEqual(['COMPARATIVO_IA_CONFIG_INCOMPLETA falta=VISION_MODEL,VISION_API_KEY']);
  });

  it('una URL que no es https, con usuario o inválida deja la IA apagada', () => {
    for (const url of ['http://proveedor.invalido.test/v1', 'https://usuario:clave@proveedor.invalido.test/v1', 'no es una url', 'ftp://x.test']) {
      const { config, avisos } = crear({ ...TODO, VISION_BASE_URL: url });
      expect(config.estado, url).toBe('apagado');
      expect(avisos).toEqual(['COMPARATIVO_IA_CONFIG_INVALIDA variable=VISION_BASE_URL']);
    }
  });

  it('sin la marca de calibración de ESTA versión del prompt queda apagada', () => {
    for (const marca of [undefined, '', 'comparativo-v0', 'comparativo-v2', 'COMPARATIVO-V1']) {
      const { config, avisos } = crear({ ...TODO, COMPARATIVO_PROMPT_CALIBRADO: marca });
      expect(config.estado, String(marca)).toBe('apagado');
      expect(avisos).toEqual(['COMPARATIVO_PROMPT_SIN_CALIBRAR']);
    }
  });

  it('NINGÚN aviso contiene la llave, la URL, el modelo ni ids de clientes', () => {
    const entornos = [
      { ...TODO, VISION_MODEL: '', COMPARATIVO_IA_CLIENTES_PERMITIDOS: `${CLIENTE},basura` },
      { ...TODO, VISION_BASE_URL: 'http://proveedor.invalido.test/v1' },
      { ...TODO, COMPARATIVO_PROMPT_CALIBRADO: 'otra', COMPARATIVO_IA_CLIENTES_PERMITIDOS: `${OTRO},x,y` },
    ];
    for (const env of entornos) {
      const todos = crear(env).avisos.join('\n');
      for (const secreto of [LLAVE, 'proveedor.invalido.test', 'modelo-x', CLIENTE, OTRO]) expect(todos).not.toContain(secreto);
    }
  });

  it('los límites se validan SIEMPRE, aun apagada, y el error nombra la variable', () => {
    expect(() => crear({ COMPARATIVO_MAX_LLAMADAS: '0' })).toThrow(/COMPARATIVO_MAX_LLAMADAS/);
    expect(() => crear({ ...TODO, COMPARATIVO_MAX_TOKENS: 'x' })).toThrow(/COMPARATIVO_MAX_TOKENS/);
    expect(() => crear({ DANOS_TIMEOUT_MS: '5' })).toThrow(/DANOS_TIMEOUT_MS/);
    expect(crear({ COMPARATIVO_MAX_LLAMADAS: '30' }).config.limites.maxLlamadasPorServicio).toBe(30);
  });

  it('las variables del módulo están listadas para leerlas del entorno', () => {
    for (const v of ['DANOS_IA_ACTIVA', 'COMPARATIVO_IA_ACTIVA', 'COMPARATIVO_PROMPT_CALIBRADO', 'COMPARATIVO_IA_CLIENTES_PERMITIDOS', 'VISION_BASE_URL', 'VISION_MODEL', 'VISION_API_KEY']) {
      expect(VARIABLES_COMPARATIVO).toContain(v);
    }
  });
});

describe('HU19 · alcance por cuenta en la configuración (RH19-31b, CA 42)', () => {
  it('IA encendida con la lista vacía o ausente: no se aplica a ningún cliente', () => {
    for (const lista of [undefined, '', '   ', ',,']) {
      const { config } = crear({ ...TODO, COMPARATIVO_IA_CLIENTES_PERMITIDOS: lista });
      expect(config.estado).toBe('activo');
      expect(config.iaPermitidaParaCliente(CLIENTE)).toBe(false);
    }
  });

  it('con el cliente en la lista sí; con otro cliente no; con «*» todos', () => {
    expect(crear({ ...TODO, COMPARATIVO_IA_CLIENTES_PERMITIDOS: CLIENTE }).config.iaPermitidaParaCliente(CLIENTE)).toBe(true);
    expect(crear({ ...TODO, COMPARATIVO_IA_CLIENTES_PERMITIDOS: CLIENTE }).config.iaPermitidaParaCliente(OTRO)).toBe(false);
    expect(crear({ ...TODO, COMPARATIVO_IA_CLIENTES_PERMITIDOS: '*' }).config.iaPermitidaParaCliente(OTRO)).toBe(true);
  });

  it('las entradas inválidas se ignoran y el aviso lleva solo el conteo', () => {
    const { avisos, config } = crear({ ...TODO, COMPARATIVO_IA_CLIENTES_PERMITIDOS: `${CLIENTE}, abc, 123` });
    expect(avisos).toEqual(['COMPARATIVO_IA_CLIENTES_INVALIDOS cantidad=2']);
    expect(config.iaPermitidaParaCliente(CLIENTE)).toBe(true);
  });

  it('la lista se lee aunque la IA esté apagada (la decisión final también mira `comparador.activo`)', () => {
    const { config } = crear({ COMPARATIVO_IA_CLIENTES_PERMITIDOS: '*' });
    expect(config.comparador.activo).toBe(false);
    expect(config.iaPermitidaParaCliente(CLIENTE)).toBe(true);
  });
});
