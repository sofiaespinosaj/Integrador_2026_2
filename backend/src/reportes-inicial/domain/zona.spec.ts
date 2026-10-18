import { leerZonaObjeto } from './zona.js';

// HU15 · T10 · RH15-23, RH15-28. La zona que manda una PERSONA (conductor o cliente) al agregar un hallazgo: un objeto { x, y, ancho, alto } con
// números dentro de la imagen (0–1). Es una zona APROXIMADA. Misma regla que el CHECK de la base y que el validador de la salida del modelo.
describe('leerZonaObjeto', () => {
  it('sin zona (ausente o nula) es válido: el hallazgo se guarda sin ubicar', () => {
    expect(leerZonaObjeto(undefined)).toBeNull();
    expect(leerZonaObjeto(null)).toBeNull();
  });

  it('una zona dentro de la imagen se devuelve redondeada a 4 decimales', () => {
    expect(leerZonaObjeto({ x: 0.123456, y: 0.2, ancho: 0.3, alto: 0.4 })).toEqual({ x: 0.1235, y: 0.2, ancho: 0.3, alto: 0.4 });
  });

  it('los extremos válidos: la imagen entera y esquinas pegadas al borde (0,9 + 0,1 = 1 sin errores de coma flotante)', () => {
    expect(leerZonaObjeto({ x: 0, y: 0, ancho: 1, alto: 1 })).toEqual({ x: 0, y: 0, ancho: 1, alto: 1 });
    expect(leerZonaObjeto({ x: 0.9, y: 0.9, ancho: 0.1, alto: 0.1 })).toEqual({ x: 0.9, y: 0.9, ancho: 0.1, alto: 0.1 });
  });

  it('ignora los campos que no conoce (no se cuelan al resultado)', () => {
    expect(leerZonaObjeto({ x: 0.1, y: 0.1, ancho: 0.2, alto: 0.2, url: 'https://evil.test', rol: 'admin' })).toEqual({ x: 0.1, y: 0.1, ancho: 0.2, alto: 0.2 });
  });

  it.each([
    ['x negativa', { x: -0.1, y: 0.1, ancho: 0.2, alto: 0.2 }],
    ['y negativa', { x: 0.1, y: -0.1, ancho: 0.2, alto: 0.2 }],
    ['ancho 0', { x: 0.1, y: 0.1, ancho: 0, alto: 0.2 }],
    ['alto 0', { x: 0.1, y: 0.1, ancho: 0.2, alto: 0 }],
    ['ancho negativo', { x: 0.5, y: 0.1, ancho: -0.1, alto: 0.2 }],
    ['se sale por la derecha', { x: 0.8, y: 0.1, ancho: 0.3, alto: 0.2 }],
    ['se sale por abajo', { x: 0.1, y: 0.8, ancho: 0.2, alto: 0.3 }],
    ['se vuelve 0 al redondear', { x: 0.99999, y: 0.1, ancho: 0.00001, alto: 0.2 }],
    ['falta una clave', { x: 0.1, y: 0.1, ancho: 0.2 }],
    ['valores como texto', { x: '0.1', y: '0.1', ancho: '0.2', alto: '0.2' }],
    ['NaN', { x: Number.NaN, y: 0.1, ancho: 0.2, alto: 0.2 }],
    ['Infinity', { x: 0.1, y: 0.1, ancho: Number.POSITIVE_INFINITY, alto: 0.2 }],
    ['nulos', { x: null, y: 0.1, ancho: 0.2, alto: 0.2 }],
    ['un arreglo en lugar de un objeto', [0.1, 0.1, 0.2, 0.2]],
    ['un texto', '0.1,0.1,0.2,0.2'],
    ['un número', 0.5],
    ['verdadero', true],
  ])('%s → inválida', (_caso, zona) => {
    expect(leerZonaObjeto(zona)).toBe('invalida');
  });
});
