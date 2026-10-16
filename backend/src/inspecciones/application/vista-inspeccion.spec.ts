import { ANGULOS_OBLIGATORIOS, PLANTILLA_ANGULOS, VERSION_PLANTILLA } from '../domain/plantilla-angulos.js';
import type { InspeccionRegistro, TomaRegistro } from './inspecciones.repositorio.js';
import { construirVista, vistaToma } from './vista-inspeccion.js';

// HU13 · T22 · RF-43. Lo que ve el conductor: la plantilla con el avance de cada ángulo. Nunca sale la ruta del objeto en Storage ni
// la clave de la toma.
const inspeccion = (estado: 'en_curso' | 'cerrada' = 'en_curso', version: number | null = null): InspeccionRegistro => ({
  id: 'insp-1',
  servicioId: 's1',
  estado,
  versionPlantilla: version,
});
let n = 0;
const toma = (angulo: string, estado: TomaRegistro['estado'], extra: Partial<TomaRegistro> = {}): TomaRegistro => ({
  id: `toma-${++n}`,
  inspeccionId: 'insp-1',
  angulo,
  intento: 1,
  estado,
  ruta: `insp-1/secreta-${n}.jpg`,
  aceptable: true,
  problemas: [],
  conAdvertencias: false,
  claveToma: `clave-${n}`,
  ...extra,
});
const angulo = (v: ReturnType<typeof construirVista>, id: string) => v.angulos.find((a) => a.id === id)!;

describe('construirVista', () => {
  it('sin inspección abierta: todos los ángulos pendientes, no se puede cerrar y faltan todos los obligatorios', () => {
    const v = construirVista('s1', null, []);
    expect(v).toMatchObject({ servicioId: 's1', iniciada: false, cerrada: false, version: VERSION_PLANTILLA, puedeCerrar: false });
    expect(v.angulos).toHaveLength(PLANTILLA_ANGULOS.length);
    expect(v.angulos.every((a) => a.estado === 'pendiente' && a.fotoId === null)).toBe(true);
    expect(v.faltan).toEqual([...ANGULOS_OBLIGATORIOS]);
  });

  it('los ángulos salen en el orden de la plantilla, con su etiqueta, instrucción, obligatoriedad, orientación y silueta', () => {
    const v = construirVista('s1', inspeccion(), []);
    expect(v.angulos.map((a) => a.id)).toEqual(PLANTILLA_ANGULOS.map((a) => a.id));
    const frente = angulo(v, 'frontal');
    expect(frente).toMatchObject({ etiqueta: 'Frente', obligatorio: true, orientacion: 'apaisada', silueta: 'frente', orden: 1 });
    expect(frente.instruccion.length).toBeGreaterThan(0);
  });

  it('el estado de cada ángulo sigue su toma vigente: tomada, confirmada y con advertencia', () => {
    const v = construirVista('s1', inspeccion(), [
      toma('frontal', 'subida'),
      toma('trasera', 'confirmada'),
      toma('capo', 'confirmada', { conAdvertencias: true, aceptable: false, problemas: [{ codigo: 'BORROSA', texto: 'Se ve borrosa.' }] }),
    ]);
    expect(angulo(v, 'frontal').estado).toBe('tomada');
    expect(angulo(v, 'trasera').estado).toBe('confirmada');
    expect(angulo(v, 'capo').estado).toBe('con_advertencia');
    expect(angulo(v, 'capo').problemas).toEqual([{ codigo: 'BORROSA', texto: 'Se ve borrosa.' }]);
    expect(angulo(v, 'tablero').estado).toBe('pendiente');
  });

  it('con varias tomas del mismo ángulo solo cuenta la vigente; las reemplazadas y las descartadas no', () => {
    const vigente = toma('frontal', 'subida', { intento: 3 });
    const v = construirVista('s1', inspeccion(), [
      toma('frontal', 'reemplazada', { intento: 1 }),
      toma('frontal', 'descartada', { intento: 2 }),
      vigente,
    ]);
    expect(angulo(v, 'frontal')).toMatchObject({ fotoId: vigente.id, intento: 3, estado: 'tomada' });
  });

  it('un ángulo con solo tomas reemplazadas o descartadas vuelve a pendiente', () => {
    const v = construirVista('s1', inspeccion(), [toma('frontal', 'descartada')]);
    expect(angulo(v, 'frontal')).toMatchObject({ estado: 'pendiente', fotoId: null, intento: null, aceptable: null });
  });

  it('se puede cerrar solo cuando los 10 obligatorios están CONFIRMADOS (una toma subida no cuenta)', () => {
    const confirmadas = ANGULOS_OBLIGATORIOS.map((a) => toma(a, 'confirmada'));
    expect(construirVista('s1', inspeccion(), confirmadas).puedeCerrar).toBe(true);
    expect(construirVista('s1', inspeccion(), confirmadas).faltan).toEqual([]);

    const unaSinConfirmar = [...confirmadas.slice(1), toma('frontal', 'subida')];
    const v = construirVista('s1', inspeccion(), unaSinConfirmar);
    expect(v.puedeCerrar).toBe(false);
    expect(v.faltan).toEqual(['frontal']);
  });

  it('los opcionales no se exigen para cerrar', () => {
    const v = construirVista('s1', inspeccion(), ANGULOS_OBLIGATORIOS.map((a) => toma(a, 'confirmada')));
    expect(angulo(v, 'baul').estado).toBe('pendiente');
    expect(v.puedeCerrar).toBe(true);
  });

  it('una inspección cerrada: cerrada = true, ya no se puede cerrar y la versión es la guardada', () => {
    const v = construirVista('s1', inspeccion('cerrada', 1), ANGULOS_OBLIGATORIOS.map((a) => toma(a, 'confirmada')));
    expect(v).toMatchObject({ iniciada: true, cerrada: true, puedeCerrar: false, version: 1, faltan: [] });
  });

  it('nunca expone la ruta del objeto ni la clave de la toma', () => {
    const v = construirVista('s1', inspeccion(), [toma('frontal', 'subida'), toma('trasera', 'confirmada')]);
    const texto = JSON.stringify(v);
    expect(texto).not.toMatch(/secreta|clave-|ruta|claveToma/);
  });

  it('no produce undefined (los datos que faltan van como null) ni NaN', () => {
    const texto = JSON.stringify(construirVista('s1', inspeccion(), [toma('frontal', 'subida', { aceptable: null })]));
    expect(texto).not.toMatch(/undefined|NaN/);
    expect(angulo(construirVista('s1', inspeccion(), [toma('frontal', 'subida', { aceptable: null })]), 'frontal').aceptable).toBeNull();
  });

  it('no altera las tomas que recibe', () => {
    const t = toma('frontal', 'subida', { problemas: [{ codigo: 'OSCURA', texto: 'x' }] });
    const antes = structuredClone(t);
    construirVista('s1', inspeccion(), [t]);
    expect(t).toEqual(antes);
  });
});

describe('vistaToma', () => {
  it('devuelve lo que la app necesita de una toma, sin ruta ni clave', () => {
    const t = toma('frontal', 'subida', { intento: 2, aceptable: false, problemas: [{ codigo: 'BORROSA', texto: 'Se ve borrosa.' }] });
    expect(vistaToma(t)).toEqual({
      id: t.id,
      angulo: 'frontal',
      intento: 2,
      estado: 'subida',
      aceptable: false,
      problemas: [{ codigo: 'BORROSA', texto: 'Se ve borrosa.' }],
      conAdvertencias: false,
      repetida: false,
    });
  });
  it('marca cuando es una repetición', () => {
    expect(vistaToma(toma('frontal', 'subida'), true).repetida).toBe(true);
  });
});
