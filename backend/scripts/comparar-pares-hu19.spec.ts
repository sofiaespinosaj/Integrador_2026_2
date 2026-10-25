import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { validarSalidaComparativo } from '../src/reportes-comparativo/domain/validador-salida.js';
import {
  ErrorComparativa,
  LIMITES_ENTRADA,
  TOKENS_PEOR_CASO_POR_PAR,
  UMBRALES_POR_DEFECTO,
  costoUsd,
  decidirVeredicto,
  estadoPrivacidad,
  evaluarPar,
  leerArgumentos,
  leerCasos,
  lineasDeInforme,
  medirPar,
  planDeEjecucion,
  rechazarCarpetaDelRepo,
  resumir,
  validarManifiesto,
  type ParMarcado,
  type ResultadoLlamada,
} from './comparar-pares-hu19.mjs';
import { estimarTokensPar } from '../src/reportes-comparativo/domain/limites.js';

// HU19 · T15 · RH19-32, RH19-33. Todo con DATOS SINTÉTICOS escritos por código: ni fotos reales, ni red, ni proveedor.
const RAIZ = resolve(import.meta.dirname, '..', '..');
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
const temporales: string[] = [];

function carpetaConCasos(casos: Record<string, { pares: unknown[]; fotos?: string[] }>): string {
  const base = mkdtempSync(join(tmpdir(), 'hu19-pares-'));
  temporales.push(base);
  for (const [nombre, { pares, fotos }] of Object.entries(casos)) {
    const ruta = join(base, nombre);
    mkdirSync(ruta);
    writeFileSync(join(ruta, 'verdad.json'), JSON.stringify({ pares }));
    const archivos = fotos ?? (pares as Array<{ inicial: string; final: string }>).flatMap((p) => [p.inicial, p.final]);
    for (const f of archivos) writeFileSync(join(ruta, f), JPEG);
  }
  return base;
}

afterEach(() => {
  while (temporales.length > 0) rmSync(temporales.pop()!, { recursive: true, force: true });
});

const par = (angulo: string, diferencias: string[] = [], etiquetas: string[] = []): ParMarcado => ({
  angulo, inicial: `${angulo}_A.jpg`, final: `${angulo}_B.jpg`, diferencias: diferencias.map((tipo) => ({ tipo })), etiquetas,
});
const llamada = (ok: boolean, diferencias: Array<[string, number]> = [], tokens = 3000, ms = 1000): ResultadoLlamada => ({
  ok, diferencias: diferencias.map(([tipo, confianza]) => ({ tipo, confianza })), tokens, ms,
});

describe('argumentos', () => {
  it('en seco por defecto, con los umbrales de partida y el máximo de llamadas', () => {
    const a = leerArgumentos(['/pares']);
    expect(a).toMatchObject({ carpeta: '/pares', reales: false, maximo: 80, dist: 'dist', precio: null, umbrales: { ...UMBRALES_POR_DEFECTO } });
  });

  it('las llamadas reales exigen --confirmo, y --confirmo solo va con ellas', () => {
    expect(() => leerArgumentos(['/pares', '--llamadas-reales'])).toThrow(/--confirmo/);
    expect(() => leerArgumentos(['/pares', '--confirmo'])).toThrow(/--llamadas-reales/);
    expect(leerArgumentos(['/pares', '--llamadas-reales', '--confirmo']).reales).toBe(true);
  });

  it('los umbrales se pasan como argumentos y se validan', () => {
    const a = leerArgumentos(['/pares', '--min-deteccion=80', '--max-falsos-positivos=5.5', '--min-validas=99']);
    expect(a.umbrales).toEqual({ minDeteccionPct: 80, maxFalsosPositivosPct: 5.5, minValidasPct: 99 });
    for (const malo of ['--min-deteccion=101', '--min-deteccion=abc', '--max-falsos-positivos=-1', '--min-validas=']) {
      expect(() => leerArgumentos(['/pares', malo])).toThrow(ErrorComparativa);
    }
  });

  it('rechaza argumentos desconocidos, llaves o URL por argumento, y exige la carpeta', () => {
    for (const malo of ['--api-key=xyz', '--base-url=https://x.test', '--modelos=a', 'otra-carpeta']) expect(() => leerArgumentos(['/pares', malo])).toThrow(ErrorComparativa);
    expect(() => leerArgumentos([])).toThrow(/carpeta/);
  });

  it('valida el máximo de llamadas y el precio', () => {
    expect(leerArgumentos(['/pares', '--maximo-llamadas=10', '--precio-usd-por-millon=0.5'])).toMatchObject({ maximo: 10, precio: 0.5 });
    for (const malo of ['--maximo-llamadas=0', '--maximo-llamadas=501', '--maximo-llamadas=2.5', '--precio-usd-por-millon=0', '--precio-usd-por-millon=x']) {
      expect(() => leerArgumentos(['/pares', malo])).toThrow(ErrorComparativa);
    }
  });
});

describe('carpeta de pares', () => {
  it('se niega a leer una carpeta dentro del repositorio (no se versionan fotos reales)', () => {
    expect(() => rechazarCarpetaDelRepo(join(RAIZ, 'backend', 'pares'), RAIZ)).toThrow(ErrorComparativa);
    expect(() => rechazarCarpetaDelRepo(join(tmpdir(), 'pares-fuera'), RAIZ)).not.toThrow();
  });

  it('lee los casos y valida las fotos', () => {
    const carpeta = carpetaConCasos({
      uno: { pares: [par('frontal', ['rayon'], ['luz_distinta']), par('capo')] },
      dos: { pares: [par('frontal')] },
    });
    const casos = leerCasos(carpeta);
    expect(casos.map((c) => c.nombre)).toEqual(['dos', 'uno']);
    expect(casos[1]!.pares[0]).toMatchObject({ angulo: 'frontal', diferencias: [{ tipo: 'rayon' }], etiquetas: ['luz_distinta'] });
    expect(planDeEjecucion(casos)).toEqual({ casos: 2, pares: 3, llamadas: 3, tokensMaximos: 3 * TOKENS_PEOR_CASO_POR_PAR });
  });

  it('el peor caso por par es el mismo de los límites del módulo', () => {
    expect(TOKENS_PEOR_CASO_POR_PAR).toBe(estimarTokensPar());
  });

  it('rechaza lo que no cumple: sin verdad.json, JSON roto, foto ausente, vacía o que no es JPEG', () => {
    const sinVerdad = mkdtempSync(join(tmpdir(), 'hu19-pares-'));
    temporales.push(sinVerdad);
    mkdirSync(join(sinVerdad, 'caso'));
    expect(() => leerCasos(sinVerdad)).toThrow(/falta verdad.json/);

    const roto = carpetaConCasos({ caso: { pares: [par('frontal')] } });
    writeFileSync(join(roto, 'caso', 'verdad.json'), '{no es json');
    expect(() => leerCasos(roto)).toThrow(/no es JSON/);

    const faltaFoto = carpetaConCasos({ caso: { pares: [par('frontal')], fotos: ['frontal_A.jpg'] } });
    expect(() => leerCasos(faltaFoto)).toThrow(/no existe la foto/);

    const vacia = carpetaConCasos({ caso: { pares: [par('frontal')] } });
    writeFileSync(join(vacia, 'caso', 'frontal_B.jpg'), Buffer.alloc(0));
    expect(() => leerCasos(vacia)).toThrow(/vacía/);

    const noJpeg = carpetaConCasos({ caso: { pares: [par('frontal')] } });
    writeFileSync(join(noJpeg, 'caso', 'frontal_A.jpg'), Buffer.from('PNG...'));
    expect(() => leerCasos(noJpeg)).toThrow(/no es un JPEG/);

    expect(() => leerCasos(join(tmpdir(), 'no-existe-hu19'))).toThrow(ErrorComparativa);
  });

  it('valida el manifiesto: ángulo, tipos, etiquetas, repetidos y límites', () => {
    const ok = { pares: [{ angulo: 'frontal', inicial: 'a.jpg', final: 'b.jpg', diferencias: [] }] };
    expect(validarManifiesto(ok, 'c')[0]!.etiquetas).toEqual([]);
    const malos: unknown[] = [
      null, {}, { pares: [] },
      { pares: [{ ...ok.pares[0], angulo: 'Frontal!' }] },
      { pares: [{ ...ok.pares[0], inicial: '../x.png' }] },
      { pares: [{ ...ok.pares[0], diferencias: [{ tipo: 'intacto' }] }] },
      { pares: [{ ...ok.pares[0], diferencias: 'no' }] },
      { pares: [{ ...ok.pares[0], etiquetas: ['nocturno'] }] },
      { pares: [ok.pares[0], ok.pares[0]] },
      { pares: Array.from({ length: LIMITES_ENTRADA.maxParesPorCaso + 1 }, (_, i) => ({ ...ok.pares[0], angulo: `a${'x'.repeat(i)}`.replace(/\d/g, '') })) },
    ];
    for (const malo of malos) expect(() => validarManifiesto(malo, 'c')).toThrow(ErrorComparativa);
  });
});

describe('métricas', () => {
  it('un par con cambio real detectado cuenta como detectado; uno sin cambio con diferencias, como falso positivo', () => {
    expect(evaluarPar(par('a', ['rayon']), llamada(true, [['golpe', 0.5]]))).toMatchObject({ detectado: true, tipoCoincide: false, falsoPositivo: false });
    expect(evaluarPar(par('a', ['rayon']), llamada(true, [['rayon', 0.5]]))).toMatchObject({ detectado: true, tipoCoincide: true });
    expect(evaluarPar(par('a', ['rayon']), llamada(true, []))).toMatchObject({ detectado: false });
    expect(evaluarPar(par('a'), llamada(true, [['golpe', 0.9]]))).toMatchObject({ falsoPositivo: true, falsoPositivoConfianzaAlta: true });
    expect(evaluarPar(par('a'), llamada(true, [['golpe', 0.3]]))).toMatchObject({ falsoPositivo: true, falsoPositivoConfianzaAlta: false });
    expect(evaluarPar(par('a'), llamada(true, []))).toMatchObject({ falsoPositivo: false, detectado: false });
  });

  it('una llamada fallida no detecta ni da falsos positivos, y no es válida', () => {
    const e = evaluarPar(par('a', ['rayon']), llamada(false));
    expect(e).toMatchObject({ valido: false, detectado: false, falsoPositivo: false });
  });

  it('resume porcentajes, tokens, tiempo, costo y los falsos positivos por etiqueta', () => {
    const ev = [
      evaluarPar(par('a', ['rayon']), llamada(true, [['rayon', 0.8]], 3000, 1000)),
      evaluarPar(par('b', ['golpe']), llamada(true, [], 3000, 3000)),
      evaluarPar(par('c', [], ['luz_distinta']), llamada(true, [['rayon', 0.5]], 2000, 2000)),
      evaluarPar(par('d', [], ['luz_distinta', 'reflejos_sombras']), llamada(true, [], 2000, 2000)),
      evaluarPar(par('e', [], []), llamada(false, [], 1000, 2000)),
    ];
    const r = resumir(ev, 0.5);
    expect(r).toMatchObject({ pares: 5, conCambioReal: 2, detectados: 1, deteccionPct: 50, sinCambio: 3, falsosPositivos: 1, falsosPositivosPct: 33.3, respuestasValidas: 4, validasPct: 80, tokens: 11_000, msPromedio: 2000 });
    expect(r.costoUsd).toBeCloseTo(0.0055);
    expect(r.porEtiqueta.luz_distinta).toEqual({ pares: 2, falsosPositivos: 1, falsosPositivosPct: 50 });
    expect(r.porEtiqueta.reflejos_sombras).toEqual({ pares: 1, falsosPositivos: 0, falsosPositivosPct: 0 });
    expect(r.porEtiqueta.suciedad_que_se_va).toBeUndefined();
  });

  it('sin precio el costo es n/d; el costo nunca es NaN', () => {
    expect(costoUsd(1000, null)).toBeNull();
    expect(resumir([evaluarPar(par('a', ['rayon']), llamada(true, [['rayon', 0.5]]))]).costoUsd).toBeNull();
    const informe = lineasDeInforme(resumir([]), decidirVeredicto(resumir([])), 'no_verificada').join('\n');
    expect(informe).not.toMatch(/NaN|undefined|null/);
  });
});

describe('veredicto (RH19-32)', () => {
  const armar = (detectados: number, conCambio: number, falsos: number, sinCambio: number, invalidos = 0) => {
    const ev = [
      ...Array.from({ length: conCambio }, (_, i) => evaluarPar(par('a', ['rayon']), llamada(true, i < detectados ? [['rayon', 0.6]] : []))),
      ...Array.from({ length: sinCambio }, (_, i) => evaluarPar(par('b'), llamada(true, i < falsos ? [['rayon', 0.6]] : []))),
    ];
    for (let i = 0; i < invalidos; i++) ev.push(evaluarPar(par('c'), llamada(false)));
    return resumir(ev);
  };

  it('apto cuando cumple los tres umbrales (los bordes cuentan)', () => {
    expect(decidirVeredicto(armar(7, 10, 1, 10))).toEqual({ veredicto: 'apto', motivos: [] });
  });

  it('no apto con cada incumplimiento y dice por qué', () => {
    expect(decidirVeredicto(armar(6, 10, 0, 10)).motivos[0]).toMatch(/detección 60 % < 70 %/);
    expect(decidirVeredicto(armar(10, 10, 2, 10)).motivos[0]).toMatch(/falsos positivos 20 % > 10 %/);
    expect(decidirVeredicto(armar(10, 10, 0, 10, 2)).motivos[0]).toMatch(/respuestas válidas 90.9 % < 95 %/);
    expect(decidirVeredicto(armar(10, 10, 0, 10, 2)).veredicto).toBe('no_apto');
  });

  it('usa los umbrales que se le pasan (los fija Sofía)', () => {
    const r = armar(6, 10, 0, 10);
    expect(decidirVeredicto(r).veredicto).toBe('no_apto');
    expect(decidirVeredicto(r, { minDeteccionPct: 50, maxFalsosPositivosPct: 10, minValidasPct: 95 }).veredicto).toBe('apto');
  });

  it('incompleto si falta alguno de los dos tipos de par; sin datos si no hubo pares', () => {
    expect(decidirVeredicto(armar(3, 3, 0, 0)).veredicto).toBe('incompleto');
    expect(decidirVeredicto(armar(0, 0, 0, 4)).veredicto).toBe('incompleto');
    expect(decidirVeredicto(resumir([])).veredicto).toBe('sin_datos');
  });

  it('la privacidad se informa pero NO cambia el veredicto', () => {
    expect(estadoPrivacidad({})).toBe('no_verificada');
    expect(estadoPrivacidad({ COMPARAR_PRIVACIDAD_VERIFICADA: ' SI ' })).toBe('verificada');
    const r = armar(10, 10, 0, 10);
    const decision = decidirVeredicto(r);
    const sin = lineasDeInforme(r, decision, 'no_verificada').join('\n');
    expect(decision.veredicto).toBe('apto');
    expect(sin).toContain('VEREDICTO DE CALIDAD: APTO');
    expect(sin).toContain('NO verificada');
    expect(sin).toContain('No bloquea');
  });
});

describe('medirPar', () => {
  const ok = (texto: string, tokens = 100) => ({ ok: true, textoRespuesta: texto, tokens });
  const medir = (comparar: ReturnType<typeof vi.fn>) =>
    medirPar({ comparar: comparar as never, validar: (t) => validarSalidaComparativo(t), jpegInicial: JPEG, jpegFinal: JPEG, versionPrompt: 'comparativo-v1', ahora: vi.fn().mockReturnValueOnce(10).mockReturnValueOnce(35) });

  it('valida la salida y devuelve las diferencias con su confianza, el consumo y el tiempo', async () => {
    const comparar = vi.fn().mockResolvedValue(ok('{"diferencias":[{"tipo":"rayon","confianza":0.7,"descripcion":"x"}]}', 321));
    expect(await medir(comparar)).toEqual({ ok: true, diferencias: [{ tipo: 'rayon', confianza: 0.7 }], tokens: 321, ms: 25 });
    expect(comparar).toHaveBeenCalledWith({ par: { inicial: JPEG, final: JPEG }, versionPrompt: 'comparativo-v1' });
  });

  it('un fallo del proveedor o una salida ilegible no es válida y conserva la causa', async () => {
    expect(await medir(vi.fn().mockResolvedValue({ ok: false, causa: 'tiempo_agotado' }))).toMatchObject({ ok: false, causa: 'tiempo_agotado', diferencias: [] });
    expect(await medir(vi.fn().mockResolvedValue(ok('esto no es json')))).toMatchObject({ ok: false, causa: 'json_invalido' });
  });
});

describe('el guion es de solo lectura y no filtra secretos', () => {
  const fuente = readFileSync(resolve(import.meta.dirname, 'comparar-pares-hu19.mjs'), 'utf8');
  const codigo = fuente.replace(/\/\/.*$/gm, '');

  it('no escribe archivos ni toca la base, Storage o la red por su cuenta', () => {
    expect(codigo).not.toMatch(/writeFileSync|appendFileSync|mkdirSync|rmSync|unlinkSync|createClient|supabase/);
    expect(codigo).not.toMatch(/\bfetch\s*\(/);
  });

  it('no imprime la llave ni la dirección del proveedor', () => {
    const impresiones = codigo.split('\n').filter((l) => /console\.(log|error)/.test(l)).join('\n');
    expect(impresiones).not.toMatch(/VISION_API_KEY|\.llave|process\.env\.VISION_BASE_URL|url\.href/);
  });

  it('en seco no lee la configuración del proveedor (la lectura va después del corte «if (!args.reales)»)', () => {
    expect(codigo.indexOf('if (!args.reales)')).toBeLessThan(codigo.indexOf("process.env.VISION_API_KEY"));
  });
});
