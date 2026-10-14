import {
  ANGULOS_OBLIGATORIOS,
  buscarAngulo,
  ORIENTACIONES,
  PLANTILLA_ANGULOS,
  VERSION_PLANTILLA,
} from './plantilla-angulos.js';

// HU13 · RF-01…RF-05. La plantilla es un DATO: estas pruebas recorren la lista, no escriben ángulos a mano salvo los que la
// historia y la decisión de Sofía fijan (frente, trasera, 2 laterales, capó, tablero y 4 ruedas obligatorios; asientos, baúl y
// habitáculo opcionales).
describe('plantilla de ángulos (HU13)', () => {
  it('tiene versión entera ≥ 1', () => {
    expect(Number.isInteger(VERSION_PLANTILLA)).toBe(true);
    expect(VERSION_PLANTILLA).toBeGreaterThanOrEqual(1);
  });

  it('tiene los 13 ángulos acordados', () => {
    expect(PLANTILLA_ANGULOS).toHaveLength(13);
  });

  it('los identificadores son únicos, estables y caben en varchar(50)', () => {
    const ids = PLANTILLA_ANGULOS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(id.length).toBeLessThanOrEqual(50);
    }
  });

  it('incluye «frontal» (el identificador que ya inserta el script de la HU33)', () => {
    expect(buscarAngulo('frontal')?.etiqueta).toBe('Frente');
  });

  it('el orden va de 1 a N sin huecos ni repetidos', () => {
    const ordenes = PLANTILLA_ANGULOS.map((a) => a.orden);
    expect(ordenes).toEqual(ordenes.map((_, i) => i + 1));
  });

  it('cada ángulo trae etiqueta e instrucción en español, sin texto vacío', () => {
    for (const a of PLANTILLA_ANGULOS) {
      expect(a.etiqueta.trim().length).toBeGreaterThan(0);
      expect(a.instruccion.trim().length).toBeGreaterThan(0);
      expect(a.etiqueta).not.toMatch(/undefined|null|NaN/);
      expect(a.instruccion).not.toMatch(/undefined|null|NaN/);
    }
  });

  it('hay 10 obligatorios y 3 opcionales, los que fijó Sofía', () => {
    const obligatorios = PLANTILLA_ANGULOS.filter((a) => a.obligatorio).map((a) => a.id);
    const opcionales = PLANTILLA_ANGULOS.filter((a) => !a.obligatorio).map((a) => a.id);
    expect(obligatorios).toEqual([
      'frontal',
      'trasera',
      'lateral_izquierdo',
      'lateral_derecho',
      'capo',
      'rueda_delantera_izquierda',
      'rueda_delantera_derecha',
      'rueda_trasera_izquierda',
      'rueda_trasera_derecha',
      'tablero',
    ]);
    expect(opcionales).toEqual(['asientos', 'baul', 'habitaculo']);
  });

  it('ANGULOS_OBLIGATORIOS sale de la misma lista, en el mismo orden', () => {
    expect(ANGULOS_OBLIGATORIOS).toEqual(PLANTILLA_ANGULOS.filter((a) => a.obligatorio).map((a) => a.id));
  });

  it('la orientación esperada es un dato por ángulo, y es una de las tres permitidas', () => {
    for (const a of PLANTILLA_ANGULOS) expect(ORIENTACIONES).toContain(a.orientacion);
  });

  it('orientación propuesta: apaisada en carrocería, tablero y habitáculo; cualquiera en ruedas, asientos y baúl', () => {
    const porId = (id: string) => buscarAngulo(id)?.orientacion;
    for (const id of ['frontal', 'trasera', 'lateral_izquierdo', 'lateral_derecho', 'capo', 'tablero', 'habitaculo']) {
      expect(porId(id)).toBe('apaisada');
    }
    for (const id of [
      'rueda_delantera_izquierda',
      'rueda_delantera_derecha',
      'rueda_trasera_izquierda',
      'rueda_trasera_derecha',
      'asientos',
      'baul',
    ]) {
      expect(porId(id)).toBe('cualquiera');
    }
  });

  it('cada ángulo apunta a una silueta', () => {
    for (const a of PLANTILLA_ANGULOS) expect(a.silueta).toMatch(/^[a-z]+$/);
  });

  it('buscarAngulo devuelve undefined para un id desconocido, vacío o con otra capitalización', () => {
    expect(buscarAngulo('inventado')).toBeUndefined();
    expect(buscarAngulo('')).toBeUndefined();
    expect(buscarAngulo('FRONTAL')).toBeUndefined();
    expect(buscarAngulo('toString')).toBeUndefined();
  });

  it('la plantilla no se puede alterar desde fuera', () => {
    expect(Object.isFrozen(PLANTILLA_ANGULOS)).toBe(true);
    expect(Object.isFrozen(PLANTILLA_ANGULOS[0])).toBe(true);
  });
});
