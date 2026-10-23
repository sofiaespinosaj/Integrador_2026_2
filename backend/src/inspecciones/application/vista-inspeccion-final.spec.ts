import { LIMITES_EXCEPCIONES, MOTIVOS_EXCEPCION } from '../domain/excepciones.js';
import { ANGULOS_OBLIGATORIOS, PLANTILLA_ANGULOS } from '../domain/plantilla-angulos.js';
import type { ExcepcionRegistro, InspeccionRegistro, TomaRegistro } from './inspecciones.repositorio.js';
import { construirVistaFinal } from './vista-inspeccion-final.js';

// HU18 · T18 · RH18-32, RH18-34, RH18-48, RH18-89, CA-30, CA-35, CA-36. Lo que recibe la app de la inspección final: la plantilla con el
// avance, qué ángulos se EXIGEN, las excepciones y el conteo EFECTIVO del tope. Nunca la ruta de Storage ni la clave de la toma.
const OBLIG = [...ANGULOS_OBLIGATORIOS];
const OPCIONALES = PLANTILLA_ANGULOS.filter((a) => !a.obligatorio).map((a) => a.id);
const [OPC1, OPC2] = OPCIONALES;
const final = (estado: 'en_curso' | 'cerrada' = 'en_curso'): InspeccionRegistro => ({ id: 'f1', servicioId: 's1', estado, versionPlantilla: null });
let n = 0;
const toma = (angulo: string, estado: TomaRegistro['estado'] = 'confirmada'): TomaRegistro => ({
  id: `t-${++n}`,
  inspeccionId: 'f1',
  angulo,
  intento: 1,
  estado,
  ruta: `f1/secreta-${n}.jpg`,
  aceptable: true,
  problemas: [],
  conAdvertencias: false,
  claveToma: `clave-secreta-${n}`,
});
const exc = (angulo: string, estado: ExcepcionRegistro['estado'] = 'activa', motivo = 'acceso_bloqueado'): ExcepcionRegistro => ({
  id: `e-${angulo}-${estado}`,
  inspeccionId: 'f1',
  angulo,
  motivo,
  estado,
});
const vista = (p: Partial<Parameters<typeof construirVistaFinal>[0]> = {}) =>
  construirVistaFinal({ servicioId: 's1', inspeccion: final(), tomas: [], excepciones: [], angulosConBaseInicial: [...OBLIG, OPC1], ...p });
const ang = (v: ReturnType<typeof vista>, id: string) => v.angulos.find((a) => a.id === id)!;

describe('ángulos exigidos (D5, D17)', () => {
  it('las obligatorias siempre; los opcionales solo con foto inicial confirmada', () => {
    const v = vista();
    for (const id of OBLIG) expect(ang(v, id).exigido).toBe(true);
    expect(ang(v, OPC1).exigido).toBe(true);
    expect(ang(v, OPC1).tieneFotoInicial).toBe(true);
    expect(ang(v, OPC2).exigido).toBe(false);
    expect(ang(v, OPC2).tieneFotoInicial).toBe(false);
  });

  it('sin inspección inicial cerrada: se exigen solo las 10 obligatorias y ningún ángulo tiene foto inicial', () => {
    const v = vista({ angulosConBaseInicial: [] });
    expect(v.angulos.filter((a) => a.exigido).map((a) => a.id)).toEqual(OBLIG);
    expect(v.angulos.some((a) => a.tieneFotoInicial)).toBe(false);
  });

  it('una obligatoria sin foto inicial se exige igual (tieneFotoInicial es false)', () => {
    const v = vista({ angulosConBaseInicial: [] });
    expect(ang(v, OBLIG[0]).exigido).toBe(true);
    expect(ang(v, OBLIG[0]).tieneFotoInicial).toBe(false);
  });
});

describe('faltan y puedeCerrar', () => {
  it('faltan = exigidos sin toma confirmada ni excepción activa, en el orden de la plantilla', () => {
    const v = vista({ tomas: [toma(OBLIG[0])], excepciones: [exc(OBLIG[1])] });
    expect(v.faltan).toEqual([...OBLIG.slice(2), OPC1]);
    expect(v.puedeCerrar).toBe(false);
  });

  it('una toma solo subida (sin confirmar) no cuenta', () => {
    const v = vista({ tomas: [toma(OBLIG[0], 'subida')] });
    expect(v.faltan).toContain(OBLIG[0]);
    expect(ang(v, OBLIG[0]).estado).toBe('tomada');
  });

  it('puede cerrar con todo cubierto por fotos o excepciones dentro del tope', () => {
    const tomas = [...OBLIG.slice(3), OPC1].map((a) => toma(a));
    const v = vista({ tomas, excepciones: OBLIG.slice(0, 3).map((a) => exc(a)) });
    expect(v.faltan).toEqual([]);
    expect(v.puedeCerrar).toBe(true);
  });

  it('NO puede cerrar si hay más excepciones efectivas que el tope', () => {
    const cubiertos = OBLIG.slice(0, LIMITES_EXCEPCIONES.maxActivas + 1);
    const tomas = [...OBLIG.slice(LIMITES_EXCEPCIONES.maxActivas + 1), OPC1].map((a) => toma(a));
    const v = vista({ tomas, excepciones: cubiertos.map((a) => exc(a)) });
    expect(v.faltan).toEqual([]);
    expect(v.excepcionesActivas).toBe(LIMITES_EXCEPCIONES.maxActivas + 1);
    expect(v.puedeCerrar).toBe(false);
  });

  it('con la inspección cerrada o sin abrir no se puede cerrar', () => {
    const todo = [...OBLIG, OPC1].map((a) => toma(a));
    expect(vista({ inspeccion: final('cerrada'), tomas: todo }).puedeCerrar).toBe(false);
    const sinAbrir = vista({ inspeccion: null });
    expect(sinAbrir.puedeCerrar).toBe(false);
    expect(sinAbrir.iniciada).toBe(false);
    expect(vista({ inspeccion: final('cerrada') }).cerrada).toBe(true);
  });
});

describe('conteo EFECTIVO de excepciones (CA-30)', () => {
  it('una excepción activa en un ángulo con toma confirmada NO cuenta y no se muestra', () => {
    const v = vista({ tomas: [toma(OBLIG[0])], excepciones: [exc(OBLIG[0]), exc(OBLIG[1])] });
    expect(v.excepcionesActivas).toBe(1);
    expect(ang(v, OBLIG[0]).excepcion).toBeNull();
    expect(ang(v, OBLIG[1]).excepcion).toMatchObject({ motivo: 'acceso_bloqueado' });
  });

  it('una excepción retirada nunca cuenta ni se muestra', () => {
    const v = vista({ excepciones: [exc(OBLIG[0], 'retirada')] });
    expect(v.excepcionesActivas).toBe(0);
    expect(ang(v, OBLIG[0]).excepcion).toBeNull();
    expect(v.faltan).toContain(OBLIG[0]);
  });

  it('expone el tope, y el catálogo de motivos viene del servidor (la app no lo copia)', () => {
    const v = vista();
    expect(v.maxExcepciones).toBe(LIMITES_EXCEPCIONES.maxActivas);
    expect(v.motivos).toEqual(MOTIVOS_EXCEPCION.map((m) => ({ codigo: m.codigo, texto: m.texto })));
  });
});

describe('privacidad y forma', () => {
  it('nunca sale la ruta de Storage, la clave de la toma ni la inspección', () => {
    const v = vista({ tomas: [toma(OBLIG[0])], excepciones: [exc(OBLIG[1])] });
    expect(JSON.stringify(v)).not.toMatch(/secreta|f1\/|clave|\.jpg|"creada|actor/i);
  });

  it('sin undefined ni NaN: los datos que faltan son null', () => {
    const v = vista();
    expect(JSON.stringify(v)).not.toMatch(/undefined|NaN/);
    expect(ang(v, OBLIG[0])).toMatchObject({ fotoId: null, intento: null, aceptable: null, excepcion: null });
    expect('hitos' in v).toBe(false);
  });

  it('los 13 ángulos de la plantilla, en su orden', () => {
    expect(vista().angulos.map((a) => a.id)).toEqual(PLANTILLA_ANGULOS.map((a) => a.id));
  });
});

describe('hitos (solo el administrador, D19)', () => {
  it('con hitos calcula los segundos entre la entrada a en_camino_regreso y el cierre', () => {
    const v = vista({ hitos: { enCaminoRegresoAt: '2026-10-21T10:00:00Z', cerradaAt: '2026-10-21T10:30:00Z' } });
    expect(v.hitos).toEqual({ enCaminoRegresoAt: '2026-10-21T10:00:00Z', cerradaAt: '2026-10-21T10:30:00Z', segundos: 1800 });
  });

  it('si falta una hora, o no se pueden leer, o el cierre es anterior, los segundos son null', () => {
    expect(vista({ hitos: { enCaminoRegresoAt: null, cerradaAt: '2026-10-21T10:30:00Z' } }).hitos?.segundos).toBeNull();
    expect(vista({ hitos: { enCaminoRegresoAt: 'ayer', cerradaAt: 'hoy' } }).hitos?.segundos).toBeNull();
    expect(vista({ hitos: { enCaminoRegresoAt: '2026-10-21T11:00:00Z', cerradaAt: '2026-10-21T10:30:00Z' } }).hitos?.segundos).toBeNull();
  });
});
