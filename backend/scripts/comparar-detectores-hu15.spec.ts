import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import {
  CRITERIO,
  UMBRAL_CONTENCION,
  ErrorComparativa,
  carpetaDentroDelRepo,
  configuracionDe,
  contencion,
  costoUsd,
  decidir,
  evaluarCaso,
  iou,
  leerCasos,
  leerEtiquetas,
  recomendar,
  rechazarCarpetaDelRepo,
  resumir,
  resumenDiagnostico,
  validarManifiesto,
  zonaDeArreglo,
  type Hallazgo,
  type LoteMedido,
  type Manifiesto,
} from './comparar-detectores-hu15.mjs';

// HU15 · T28 · RH15-76. Todo con DATOS SINTÉTICOS escritos por código: ni fotos reales, ni red, ni proveedor.
const RAIZ = resolve(import.meta.dirname, '..', '..');
const banda = (c: number) => (c < 0.4 ? 'baja' : c < 0.75 ? 'media' : 'alta');
const zona = (x: number, y: number, ancho: number, alto: number) => ({ x, y, ancho, alto });

describe('la carpeta de fotos reales NO puede estar dentro del repositorio', () => {
  it('dentro del repo, en la raíz del repo o en una subcarpeta → se rechaza', () => {
    expect(carpetaDentroDelRepo(RAIZ, RAIZ)).toBe(true);
    expect(carpetaDentroDelRepo(join(RAIZ, 'fotos'), RAIZ)).toBe(true);
    expect(carpetaDentroDelRepo(join(RAIZ, 'backend', 'scripts', '..', 'fotos'), RAIZ)).toBe(true);
    expect(() => rechazarCarpetaDelRepo(join(RAIZ, 'fotos-de-prueba'), RAIZ)).toThrow(/dentro del repositorio/);
    expect(() => rechazarCarpetaDelRepo(RAIZ, RAIZ)).toThrow(ErrorComparativa);
  });

  it('fuera del repo → se acepta (una carpeta hermana con el mismo prefijo de nombre NO cuenta como dentro)', () => {
    expect(carpetaDentroDelRepo(resolve(RAIZ, '..', 'fotos'), RAIZ)).toBe(false);
    expect(carpetaDentroDelRepo(`${RAIZ}-otro`, RAIZ)).toBe(false);
    expect(() => rechazarCarpetaDelRepo(join(tmpdir(), 'comparativa-hu15-inexistente'), RAIZ)).not.toThrow();
  });

  it('una ruta con «..» que vuelve a entrar al repo se rechaza', () => {
    expect(carpetaDentroDelRepo(join(RAIZ, '..', RAIZ.split(/[\\/]/).pop() as string, 'x'), RAIZ)).toBe(true);
  });
});

describe('validarManifiesto (verdad.json de un carro)', () => {
  const bueno = (): Manifiesto => ({
    dano: true,
    fotos: [
      { archivo: 'frontal.jpg', angulo: 'frontal', danos: [{ tipo: 'rayon', zona: [0.1, 0.1, 0.2, 0.2] }] },
      { archivo: 'trasera.jpg', angulo: 'trasera', danos: [] },
    ],
  });
  const cambiar = (f: (m: Manifiesto) => void) => {
    const m = bueno();
    f(m);
    return m;
  };

  it('uno bueno pasa, y uno sin daños con todas las listas vacías también', () => {
    expect(validarManifiesto(bueno(), 'c1')).toBeTruthy();
    expect(validarManifiesto({ dano: false, fotos: [{ archivo: 'a.JPG', angulo: 'frontal', danos: [] }] }, 'c2')).toBeTruthy();
  });

  it.each([
    ['no es un objeto', null],
    ['dano no es booleano', { dano: 'si', fotos: [] }],
    ['sin fotos', { dano: false, fotos: [] }],
    ['archivo con ruta', cambiar((m) => { m.fotos[0]!.archivo = '../frontal.jpg'; })],
    ['archivo con barra', cambiar((m) => { m.fotos[0]!.archivo = 'a/frontal.jpg'; })],
    ['archivo que no es jpg', cambiar((m) => { m.fotos[0]!.archivo = 'frontal.png'; })],
    ['archivo repetido', cambiar((m) => { m.fotos[1]!.archivo = 'frontal.jpg'; })],
    ['sin ángulo', cambiar((m) => { m.fotos[0]!.angulo = ''; })],
    ['tipo fuera del enum', cambiar((m) => { m.fotos[0]!.danos[0]!.tipo = 'quemado'; })],
    ['zona fuera de la imagen', cambiar((m) => { m.fotos[0]!.danos[0]!.zona = [0.9, 0.1, 0.5, 0.2]; })],
    ['zona con ancho 0', cambiar((m) => { m.fotos[0]!.danos[0]!.zona = [0.1, 0.1, 0, 0.2]; })],
    ['zona con NaN', cambiar((m) => { m.fotos[0]!.danos[0]!.zona = [0.1, Number.NaN, 0.2, 0.2]; })],
    ['dano true sin daños marcados', cambiar((m) => { m.fotos[0]!.danos = []; })],
    ['dano false con daños marcados', cambiar((m) => { m.dano = false; })],
  ])('rechaza: %s', (_n, m) => {
    expect(() => validarManifiesto(m, 'c1')).toThrow(ErrorComparativa);
  });
});

describe('zonas: solapamiento y contención', () => {
  it('iou: idénticas 1, disjuntas 0, mitad de solape 1/3', () => {
    expect(iou(zona(0.1, 0.1, 0.2, 0.2), zona(0.1, 0.1, 0.2, 0.2))).toBeCloseTo(1, 10);
    expect(iou(zona(0, 0, 0.1, 0.1), zona(0.5, 0.5, 0.1, 0.1))).toBe(0);
    expect(iou(zona(0, 0, 0.2, 0.2), zona(0.1, 0, 0.2, 0.2))).toBeCloseTo(1 / 3, 10);
  });

  it('contención: qué fracción del daño marcado cae dentro de la zona del modelo', () => {
    const real = zona(0.4, 0.4, 0.1, 0.1);
    expect(contencion(zona(0.3, 0.3, 0.4, 0.4), real)).toBeCloseTo(1, 10);
    expect(contencion(zona(0.45, 0.4, 0.3, 0.3), real)).toBeCloseTo(0.5, 10);
    expect(contencion(zona(0.9, 0.9, 0.05, 0.05), real)).toBe(0);
    expect(contencion(zona(0, 0, 1, 1), zona(0.1, 0.1, 0, 0))).toBe(0);
  });

  it('zonaDeArreglo convierte [x, y, ancho, alto]', () => {
    expect(zonaDeArreglo([0.1, 0.2, 0.3, 0.4])).toEqual({ x: 0.1, y: 0.2, ancho: 0.3, alto: 0.4 });
  });
});

describe('evaluarCaso', () => {
  const carroConDanos: Manifiesto = {
    dano: true,
    fotos: [
      { archivo: 'frontal.jpg', angulo: 'frontal', danos: [{ tipo: 'rayon', zona: [0.4, 0.4, 0.1, 0.1] }, { tipo: 'golpe', zona: [0.1, 0.1, 0.1, 0.1] }] },
      { archivo: 'capo.jpg', angulo: 'capo', danos: [{ tipo: 'abolladura', zona: [0.5, 0.5, 0.2, 0.2] }] },
    ],
  };
  const h = (fotoId: string, tipo: string, z: ReturnType<typeof zona> | null, confianza = 0.9): Hallazgo => ({ fotoId, tipo, zona: z, confianza });
  const evaluar = (hallazgos: Hallazgo[], caso: Manifiesto = carroConDanos) => evaluarCaso({ caso, hallazgos, bandaDe: banda });

  it('detecta y localiza cuando el modelo señala el tipo en la foto y la zona contiene el daño', () => {
    const e = evaluar([h('frontal.jpg', 'rayon', zona(0.35, 0.35, 0.2, 0.2))]);
    expect(e.danos[0]).toMatchObject({ foto: 'frontal.jpg', tipo: 'rayon', detectado: true, localizado: true });
    expect(e.danos[0]!.iou).toBeGreaterThan(0);
    expect(e.danos[1]).toMatchObject({ tipo: 'golpe', detectado: false, localizado: false, iou: null });
  });

  it('detectado pero MAL ubicado: la zona no contiene el daño → detectado sí, localizado no', () => {
    const e = evaluar([h('frontal.jpg', 'rayon', zona(0.8, 0.8, 0.1, 0.1))]);
    expect(e.danos[0]).toMatchObject({ detectado: true, localizado: false, iou: 0 });
  });

  it('el umbral de localización es 0,5: con la mitad del daño dentro de la zona SÍ está localizado; con menos, no', () => {
    expect(UMBRAL_CONTENCION).toBe(0.5);
    // Daño marcado 0,4–0,5 en x e y. La zona del modelo cubre la mitad izquierda (0,4–0,45 de ancho) o solo una quinta parte.
    const mitad = evaluar([h('frontal.jpg', 'rayon', zona(0.3, 0.3, 0.15, 0.3))]);
    expect(mitad.danos[0]).toMatchObject({ detectado: true, localizado: true });
    const poco = evaluar([h('frontal.jpg', 'rayon', zona(0.3, 0.3, 0.12, 0.3))]);
    expect(poco.danos[0]).toMatchObject({ detectado: true, localizado: false });
  });

  it('un hallazgo sin zona detecta pero no localiza (y no tiene solapamiento)', () => {
    const e = evaluar([h('frontal.jpg', 'rayon', null)]);
    expect(e.danos[0]).toMatchObject({ detectado: true, localizado: false, iou: null });
  });

  it('el tipo equivocado o la foto equivocada NO cuentan como detectado', () => {
    expect(evaluar([h('frontal.jpg', 'golpe', zona(0.4, 0.4, 0.1, 0.1))]).danos[0]!.detectado).toBe(false);
    expect(evaluar([h('capo.jpg', 'rayon', zona(0.4, 0.4, 0.1, 0.1))]).danos[0]!.detectado).toBe(false);
  });

  it('con varios candidatos elige el de mayor solapamiento y cada hallazgo se usa UNA sola vez', () => {
    const lejos = h('frontal.jpg', 'rayon', zona(0.7, 0.7, 0.1, 0.1));
    const cerca = h('frontal.jpg', 'rayon', zona(0.4, 0.4, 0.1, 0.1));
    const e = evaluar([lejos, cerca]);
    expect(e.danos[0]).toMatchObject({ detectado: true, localizado: true });
    expect(e.noCoincidentes).toBe(1);
    // Dos daños del mismo tipo y un solo hallazgo: solo uno se detecta.
    const dos: Manifiesto = { dano: true, fotos: [{ archivo: 'a.jpg', angulo: 'frontal', danos: [{ tipo: 'rayon', zona: [0.1, 0.1, 0.1, 0.1] }, { tipo: 'rayon', zona: [0.6, 0.6, 0.1, 0.1] }] }] };
    const e2 = evaluar([h('a.jpg', 'rayon', zona(0.1, 0.1, 0.1, 0.1))], dos);
    expect(e2.danos.filter((d) => d.detectado)).toHaveLength(1);
  });

  it('en un carro CON daños los hallazgos sin pareja se cuentan aparte (no son falsos positivos)', () => {
    const e = evaluar([h('capo.jpg', 'rayon', zona(0.1, 0.1, 0.1, 0.1))]);
    expect(e.noCoincidentes).toBe(1);
    expect(e.falsosPositivos).toEqual([]);
  });

  it('en un carro SIN daños, todo hallazgo es un falso positivo, con su banda de confianza', () => {
    const limpio: Manifiesto = { dano: false, fotos: [{ archivo: 'a.jpg', angulo: 'frontal', danos: [] }] };
    const e = evaluar([h('a.jpg', 'rayon', null, 0.2), h('a.jpg', 'golpe', null, 0.9), h('a.jpg', 'golpe', null, 0.5)], limpio);
    expect(e.falsosPositivos.map((f) => f.banda).sort()).toEqual(['alta', 'baja', 'media']);
    expect(e.danos).toEqual([]);
  });

  it('un carro sin daños y sin hallazgos: todo en cero', () => {
    const limpio: Manifiesto = { dano: false, fotos: [{ archivo: 'a.jpg', angulo: 'frontal', danos: [] }] };
    expect(evaluar([], limpio)).toEqual({ danos: [], falsosPositivos: [], noCoincidentes: 0 });
  });
});

describe('resumir', () => {
  const lote = (ok: boolean, extra: Partial<LoteMedido> = {}): LoteMedido => ({ ok, tokens: 1000, ms: 2000, ...extra });
  const conDanos = (detectados: number, total: number) => ({
    danos: Array.from({ length: total }, (_v, i) => ({ foto: 'a.jpg', tipo: 'rayon', detectado: i < detectados, localizado: i < detectados / 2, iou: i < detectados ? 0.4 : null })),
    falsosPositivos: [] as Array<{ banda: string }>,
    noCoincidentes: 0,
  });

  it('calcula porcentajes, solapamiento medio, falsos positivos por banda, lotes inválidos por causa, costo y tiempo por servicio', () => {
    const r = resumir({
      modelo: 'm',
      evaluaciones: [conDanos(8, 10), { danos: [], falsosPositivos: [{ banda: 'baja' }, { banda: 'alta' }], noCoincidentes: 3 }],
      lotes: [lote(true), lote(true), lote(false, { causa: 'json_invalido' }), lote(false, { causa: 'json_invalido' }), lote(false, { causa: 'tiempo_agotado' })],
      servicios: 2,
      precioUsdPorMillon: 2,
    });
    expect(r.danosTotal).toBe(10);
    expect(r.danosDetectados).toBe(8);
    expect(r.detectadosPct).toBe(80);
    expect(r.localizados).toBe(4);
    expect(r.localizadosPctDeDetectados).toBe(50);
    expect(r.iouPromedio).toBeCloseTo(0.4, 10);
    expect(r.falsosPositivosSinDanos).toEqual({ total: 2, baja: 1, media: 0, alta: 1 });
    expect(r.noCoincidentes).toBe(3);
    expect(r.lotes).toEqual({ total: 5, validos: 2, invalidos: 3, validosPct: 40, causas: { json_invalido: 2, tiempo_agotado: 1 } });
    expect(r.tokens).toBe(5000);
    expect(r.costoPorServicioUsd).toBeCloseTo((5000 / 1_000_000) * 2 / 2, 10);
    expect(r.msPorServicio).toBe(5000);
  });

  it('sin daños marcados ni lotes, los porcentajes son «no disponible» (null), nunca NaN', () => {
    const r = resumir({ modelo: 'm', evaluaciones: [], lotes: [], servicios: 0, precioUsdPorMillon: 1 });
    expect(r.detectadosPct).toBeNull();
    expect(r.lotes.validosPct).toBeNull();
    expect(r.iouPromedio).toBeNull();
    expect(r.costoPorServicioUsd).toBeNull();
    expect(r.msPorServicio).toBeNull();
    expect(JSON.stringify(r)).not.toMatch(/NaN|Infinity/);
  });

  it('costoUsd: tokens × precio por millón; entradas inválidas → null', () => {
    expect(costoUsd(500_000, 2)).toBe(1);
    expect(costoUsd(-1, 2)).toBeNull();
    expect(costoUsd(10, Number.NaN)).toBeNull();
  });
});

describe('decidir: el criterio de design §14', () => {
  const resumenCon = (cambios: { detectados?: number; fp?: { total: number; baja: number }; validos?: number }) => {
    const detectados = cambios.detectados ?? 10;
    const fp = cambios.fp ?? { total: 0, baja: 0 };
    const validos = cambios.validos ?? 20;
    return resumir({
      modelo: 'm',
      evaluaciones: [
        { danos: Array.from({ length: 10 }, (_v, i) => ({ foto: 'a', tipo: 'rayon', detectado: i < detectados, localizado: false, iou: null })), falsosPositivos: [], noCoincidentes: 0 },
        { danos: [], falsosPositivos: [...Array(fp.baja).fill({ banda: 'baja' }), ...Array(fp.total - fp.baja).fill({ banda: 'alta' })], noCoincidentes: 0 },
      ],
      lotes: Array.from({ length: 20 }, (_v, i) => ({ ok: i < validos, causa: 'json_invalido', tokens: 1, ms: 1 })),
      servicios: 2,
      precioUsdPorMillon: 1,
    });
  };

  it('el criterio es el del diseño', () => {
    expect(CRITERIO).toEqual({ minimoDetectadosPct: 70, minimoLotesValidosPct: 95, maximoFalsosPositivosConfianzaBaja: 1 });
  });

  it('cumple todo y la privacidad está verificada → apto', () => {
    expect(decidir(resumenCon({}), { privacidadVerificada: true })).toMatchObject({ veredicto: 'apto', pasaCalidad: true, pasaPrivacidad: true, motivos: [] });
  });

  it('cumple la calidad pero SIN privacidad verificada → no pasa a producción', () => {
    expect(decidir(resumenCon({})).veredicto).toBe('no_apto_privacidad');
    expect(decidir(resumenCon({}), { privacidadVerificada: false })).toMatchObject({ pasaCalidad: true, pasaPrivacidad: false });
  });

  it('daños detectados: 7 de 10 (70 %) pasa; 6 de 10 no', () => {
    expect(decidir(resumenCon({ detectados: 7 }), { privacidadVerificada: true }).pasaCalidad).toBe(true);
    const d = decidir(resumenCon({ detectados: 6 }), { privacidadVerificada: true });
    expect(d.pasaCalidad).toBe(false);
    expect(d.veredicto).toBe('no_apto_calidad');
    expect(d.motivos.join(' ')).toMatch(/60 %/);
  });

  it('falsos positivos en carros sin daños: 0 pasa; 1 de confianza baja pasa; 1 de confianza alta no; 2 de confianza baja no', () => {
    const pasa = (fp: { total: number; baja: number }) => decidir(resumenCon({ fp }), { privacidadVerificada: true }).pasaCalidad;
    expect(pasa({ total: 0, baja: 0 })).toBe(true);
    expect(pasa({ total: 1, baja: 1 })).toBe(true);
    expect(pasa({ total: 1, baja: 0 })).toBe(false);
    expect(pasa({ total: 2, baja: 2 })).toBe(false);
  });

  it('lotes válidos: 19 de 20 (95 %) pasa; 18 de 20 no', () => {
    expect(decidir(resumenCon({ validos: 19 }), { privacidadVerificada: true }).pasaCalidad).toBe(true);
    expect(decidir(resumenCon({ validos: 18 }), { privacidadVerificada: true }).pasaCalidad).toBe(false);
  });

  it('sin datos (null) nunca pasa', () => {
    const vacio = resumir({ modelo: 'm', evaluaciones: [], lotes: [], servicios: 0, precioUsdPorMillon: 1 });
    expect(decidir(vacio, { privacidadVerificada: true }).pasaCalidad).toBe(false);
  });

  it('recomendar: entre los aptos elige el que más detecta y, a igualdad, el más barato; si ninguno, IA apagada', () => {
    const apto = (modelo: string, detectados: number, precio: number) => {
      const resumen = { ...resumenCon({ detectados }), modelo, costoPorServicioUsd: precio };
      return { resumen, decision: decidir(resumen, { privacidadVerificada: true }) };
    };
    expect(recomendar([apto('a', 8, 0.01), apto('b', 9, 0.05), apto('c', 9, 0.02)]).modelo).toBe('c');
    const noApto = { resumen: resumenCon({ detectados: 1 }), decision: decidir(resumenCon({ detectados: 1 }), { privacidadVerificada: true }) };
    const r = recomendar([noApto]);
    expect(r.modelo).toBeNull();
    expect(r.texto).toMatch(/APAGADA/);
  });
});

describe('configuración por entorno (nunca por argumento) y argumentos', () => {
  const completo = {
    COMPARAR_DEEPSEEK_BASE_URL: 'https://proveedor.invalido/v1',
    COMPARAR_DEEPSEEK_MODEL: 'modelo',
    COMPARAR_DEEPSEEK_API_KEY: 'llave-de-juguete',
    COMPARAR_DEEPSEEK_PRECIO_USD_POR_MILLON: '0.6',
  };

  it('completa → lista; privacidad solo con «si»', () => {
    expect(configuracionDe('deepseek', completo)).toMatchObject({ completa: true, faltan: [], precioUsdPorMillon: 0.6, privacidadVerificada: false });
    expect(configuracionDe('deepseek', { ...completo, COMPARAR_DEEPSEEK_PRIVACIDAD_VERIFICADA: 'SI' }).privacidadVerificada).toBe(true);
    expect(configuracionDe('deepseek', { ...completo, COMPARAR_DEEPSEEK_PRIVACIDAD_VERIFICADA: 'true' }).privacidadVerificada).toBe(false);
  });

  it('lo que falta se nombra (solo nombres de variables, nunca valores)', () => {
    const c = configuracionDe('deepseek', { COMPARAR_DEEPSEEK_API_KEY: 'llave-de-juguete' });
    expect(c.completa).toBe(false);
    expect(c.faltan).toEqual(['COMPARAR_DEEPSEEK_BASE_URL', 'COMPARAR_DEEPSEEK_MODEL']);
    expect(JSON.stringify(c.faltan)).not.toContain('llave-de-juguete');
  });

  it('el precio es opcional: sin él la configuración está completa y el costo sale «n/d» (null)', () => {
    const { COMPARAR_DEEPSEEK_PRECIO_USD_POR_MILLON: _precio, ...sinPrecio } = completo;
    const c = configuracionDe('deepseek', sinPrecio);
    expect(c.completa).toBe(true);
    expect(Number.isNaN(c.precioUsdPorMillon)).toBe(true);
  });

  describe('respaldo en las VISION_* de la app (la llave que ya está en backend/.env)', () => {
    const vision = { VISION_BASE_URL: 'https://proveedor.invalido/v1', VISION_MODEL: 'modelo-v', VISION_API_KEY: 'llave-vision' };

    it('sin variables propias usa VISION_BASE_URL, VISION_MODEL y VISION_API_KEY', () => {
      const c = configuracionDe('kavantic', vision);
      expect(c).toMatchObject({ completa: true, faltan: [], baseUrl: vision.VISION_BASE_URL, modelo: 'modelo-v', llave: 'llave-vision' });
    });

    it('una variable propia gana sobre el respaldo, campo por campo', () => {
      const c = configuracionDe('kavantic', { ...vision, COMPARAR_KAVANTIC_MODEL: 'otro-modelo' });
      expect(c).toMatchObject({ modelo: 'otro-modelo', llave: 'llave-vision' });
    });

    it('con el respaldo incompleto sigue nombrando lo que falta (las variables PROPIAS, no la llave)', () => {
      const c = configuracionDe('kavantic', { VISION_API_KEY: 'llave-vision' });
      expect(c.completa).toBe(false);
      expect(c.faltan).toEqual(['COMPARAR_KAVANTIC_BASE_URL', 'COMPARAR_KAVANTIC_MODEL']);
    });

    it('el respaldo también debe ser https sin credenciales', () => {
      expect(configuracionDe('kavantic', { ...vision, VISION_BASE_URL: 'http://proveedor.invalido/v1' }).completa).toBe(false);
    });
  });

  it.each([
    ['http sin cifrar', { COMPARAR_DEEPSEEK_BASE_URL: 'http://proveedor.invalido/v1' }],
    ['con credenciales', { COMPARAR_DEEPSEEK_BASE_URL: 'https://u:p@proveedor.invalido/v1' }],
    ['precio cero', { COMPARAR_DEEPSEEK_PRECIO_USD_POR_MILLON: '0' }],
    ['precio con texto', { COMPARAR_DEEPSEEK_PRECIO_USD_POR_MILLON: 'barato' }],
  ])('%s → configuración con problemas, no completa', (_n, cambio) => {
    const c = configuracionDe('deepseek', { ...completo, ...cambio });
    expect(c.completa).toBe(false);
    expect(c.problemas.length).toBeGreaterThan(0);
  });

  it('etiquetas: se aceptan letras y números; vacías, repetidas o raras se rechazan', () => {
    expect(leerEtiquetas('deepseek, openai ,claude')).toEqual(['deepseek', 'openai', 'claude']);
    for (const malo of [undefined, '', ',', 'a b', 'a/b', '1a', 'x'.repeat(21), 'a,A']) expect(() => leerEtiquetas(malo)).toThrow(ErrorComparativa);
  });
});

describe('leerCasos: lee una carpeta de carros (sintética, en el directorio temporal)', () => {
  let carpeta = '';
  beforeEach(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'comparativa-hu15-'));
  });
  afterEach(() => rmSync(carpeta, { recursive: true, force: true }));

  const sembrar = (nombre: string, manifiesto: unknown, archivos = ['frontal.jpg']) => {
    mkdirSync(join(carpeta, nombre));
    writeFileSync(join(carpeta, nombre, 'verdad.json'), JSON.stringify(manifiesto));
    for (const a of archivos) writeFileSync(join(carpeta, nombre, a), Buffer.from('no-es-una-foto-real'));
  };
  const limpio = { dano: false, fotos: [{ archivo: 'frontal.jpg', angulo: 'frontal', danos: [] }] };

  it('lee los carros en orden, con su manifiesto', () => {
    sembrar('carro-02', limpio);
    sembrar('carro-01', { dano: true, fotos: [{ archivo: 'frontal.jpg', angulo: 'frontal', danos: [{ tipo: 'rayon', zona: [0.1, 0.1, 0.2, 0.2] }] }] });
    const casos = leerCasos(carpeta);
    expect(casos.map((c) => c.nombre)).toEqual(['carro-01', 'carro-02']);
    expect(casos[0]!.dano).toBe(true);
  });

  it('falta verdad.json, falta una foto, carpeta vacía o nombre raro → ErrorComparativa', () => {
    expect(() => leerCasos(carpeta)).toThrow(/ninguna subcarpeta/);
    mkdirSync(join(carpeta, 'sin-manifiesto'));
    expect(() => leerCasos(carpeta)).toThrow(/verdad\.json/);
    rmSync(join(carpeta, 'sin-manifiesto'), { recursive: true });
    sembrar('sin-foto', limpio, []);
    expect(() => leerCasos(carpeta)).toThrow(/no existe una de las fotos/);
    rmSync(join(carpeta, 'sin-foto'), { recursive: true });
    mkdirSync(join(carpeta, 'nombre raro'));
    expect(() => leerCasos(carpeta)).toThrow(/subcarpeta/);
  });

  it('un manifiesto inválido nombra el carro y no repite contenido', () => {
    sembrar('carro-roto', { dano: true, fotos: [{ archivo: 'frontal.jpg', angulo: 'frontal', danos: [] }] });
    expect(() => leerCasos(carpeta)).toThrow(/carro-roto/);
  });
});

describe('resumenDiagnostico: solo números y tipos del enum, nunca el texto del modelo', () => {
  it('lista tipo y zona de cada hallazgo, también los que el validador descartaría (zona fuera de la imagen)', () => {
    const texto = '{"hallazgos":[{"foto":"F1","tipo":"rayon","zona":[0.1,0.2,0.3,0.4],"confianza":0.9,"descripcion":"texto-secreto"},{"foto":"F1","tipo":"golpe","zona":[120,80,300,200],"descripcion":"otro-secreto"}]}';
    expect(resumenDiagnostico(texto)).toEqual([
      { tipo: 'rayon', zona: [0.1, 0.2, 0.3, 0.4] },
      { tipo: 'golpe', zona: [120, 80, 300, 200] },
    ]);
    expect(JSON.stringify(resumenDiagnostico(texto))).not.toContain('secreto');
  });

  it('un tipo que no es del enum sale como «?», y una zona que no son 4 números como null', () => {
    const r = resumenDiagnostico('{"hallazgos":[{"tipo":"texto-del-modelo","zona":"arriba"},{"tipo":"rayon","zona":[1,2,"x",4]},{"tipo":"rayon"}]}');
    expect(r).toEqual([{ tipo: '?', zona: null }, { tipo: 'rayon', zona: null }, { tipo: 'rayon', zona: null }]);
  });

  it('texto con basura alrededor se tolera; JSON roto o sin lista da lista vacía', () => {
    expect(resumenDiagnostico('Aquí va: {"hallazgos":[{"tipo":"rayon","zona":[0,0,1,1]}]} fin')).toHaveLength(1);
    for (const malo of ['', 'no es json', '{"hallazgos":3}', '{"otro":[]}', '{', null as never]) expect(resumenDiagnostico(malo)).toEqual([]);
  });

  it('limita a 20 hallazgos', () => {
    const muchos = JSON.stringify({ hallazgos: Array.from({ length: 50 }, () => ({ tipo: 'rayon', zona: [0, 0, 1, 1] })) });
    expect(resumenDiagnostico(muchos)).toHaveLength(20);
  });
});

describe('el guion respeta las reglas (contrato de fuente)', () => {
  const codigo = readFileSync(join(import.meta.dirname, 'comparar-detectores-hu15.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('es de SOLO LECTURA: no escribe archivos, ni usa la base, ni Storage, ni Supabase', () => {
    expect(sinComentarios).not.toMatch(/writeFile|appendFile|createWriteStream|mkdirSync|rmSync|unlinkSync|renameSync|copyFile/);
    expect(sinComentarios).not.toMatch(/supabase|createClient|\.insert\(|\.update\(|\.delete\(|\.upload\(|\.rpc\(/i);
  });

  it('se niega a leer una carpeta dentro del repo ANTES de leer cualquier cosa de ella', () => {
    const iRechazo = sinComentarios.indexOf('rechazarCarpetaDelRepo(args.carpeta, raizRepo)');
    const iLectura = sinComentarios.indexOf('leerCasos(args.carpeta)');
    expect(iRechazo).toBeGreaterThan(-1);
    expect(iRechazo).toBeLessThan(iLectura);
  });

  it('por defecto NO llama a nadie: las llamadas reales exigen --llamadas-reales y --confirmo', () => {
    expect(sinComentarios).toContain("--llamadas-reales exige --confirmo");
    const iSeco = sinComentarios.indexOf('if (!args.reales) {');
    const iLlamada = sinComentarios.indexOf('detector.detectar(');
    expect(iSeco).toBeGreaterThan(-1);
    expect(iSeco).toBeLessThan(iLlamada);
  });

  it('la llave, la URL y el modelo salen SOLO del entorno: ningún argumento los recibe y nada se escribe en el código', () => {
    expect(sinComentarios).not.toMatch(/--(llave|api-key|key|url|base-url)/i);
    expect(sinComentarios).not.toMatch(/sk-[A-Za-z0-9_-]{16,}/);
    expect(sinComentarios).not.toMatch(/https?:\/\//);
    expect(sinComentarios).not.toMatch(/console\.\w+\([^)]*(llave|\.llave|baseUrl)/);
  });

  it('no imprime respuestas del modelo ni fotos: solo métricas, y el error inesperado no lleva detalles', () => {
    expect(sinComentarios).not.toMatch(/console\.\w+\([^)]*(textoRespuesta|jpeg|limpio|readFileSync)/);
    expect(sinComentarios).toContain('sin detalles para no filtrar datos');
  });

  it('usa el detector, el validador y las bandas REALES del backend (compilados), con el silencio como logger', () => {
    for (const modulo of ['detector-danos.compatible-openai.js', 'validador-salida.js', 'bandas-confianza.js', 'lotes.js', 'prompt-danos.js']) expect(sinComentarios).toContain(modulo);
    expect(sinComentarios).toContain('warn: () => undefined');
  });

  it('lee backend/.env (como los demás scripts) ANTES de leer la configuración, y no imprime ningún valor del entorno', () => {
    const iEnv = sinComentarios.indexOf("process.loadEnvFile('.env')");
    const iConfig = sinComentarios.indexOf('configuracionDe(e, process.env)');
    expect(iEnv).toBeGreaterThan(-1);
    expect(iEnv).toBeLessThan(iConfig);
    expect(sinComentarios).not.toMatch(/console\.\w+\([^)]*process\.env/);
  });

  it('el modo --diagnostico imprime solo lo que devuelve resumenDiagnostico (números y tipos), nunca el texto de la respuesta', () => {
    expect(sinComentarios).toContain("'--diagnostico'");
    expect(sinComentarios).toContain('resumenDiagnostico(salida.textoRespuesta)');
    expect(sinComentarios).not.toMatch(/console\.\w+\([^)]*textoRespuesta/);
  });

  it('--lote=N (1 a 5) cambia cuántas fotos van en cada llamada, para medir si menos fotos por llamada detecta mejor', () => {
    expect(sinComentarios).toContain("'--lote'");
    expect(sinComentarios).toContain('construirLotes(c.fotos.map((f) => ({ fotoId: f.archivo, angulo: f.angulo })), args.lote)');
    expect(sinComentarios).toMatch(/--lote debe ser un entero entre 1 y 5/);
  });

  it('pone un tope a las llamadas (--maximo-llamadas) y a las fotos y casos de entrada', () => {
    expect(sinComentarios).toContain('--maximo-llamadas');
    expect(sinComentarios).toContain('LIMITES_ENTRADA.maxFotosTotal');
  });
});
