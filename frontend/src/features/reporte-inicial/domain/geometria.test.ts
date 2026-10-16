import { describe, expect, it } from 'vitest';
import { posicionRotulo, rectanguloEnPixeles } from './geometria';

// HU15 · T34 · RH15-68. La zona APROXIMADA (cuadro normalizado 0–1) se dibuja sobre la foto: estas funciones puras la pasan a píxeles y ubican su rótulo
// sin salirse de la foto. Una zona inválida o una foto sin tamaño no se dibuja (null), nunca un recuadro roto.
const z = (x: number, y: number, ancho: number, alto: number) => ({ x, y, ancho, alto });

describe('rectanguloEnPixeles', () => {
  it('escala la zona al tamaño de la foto mostrada', () => {
    expect(rectanguloEnPixeles(z(0.1, 0.2, 0.3, 0.4), 400, 200)).toEqual({ x: 40, y: 40, ancho: 120, alto: 80 });
  });

  it('una zona que ocupa toda la foto cabe justo', () => {
    expect(rectanguloEnPixeles(z(0, 0, 1, 1), 320, 240)).toEqual({ x: 0, y: 0, ancho: 320, alto: 240 });
  });

  it('redondea a décimas de píxel (sin decimales infinitos)', () => {
    const r = rectanguloEnPixeles(z(1 / 3, 1 / 3, 1 / 3, 1 / 3), 100, 100);
    expect(r).toEqual({ x: 33.3, y: 33.3, ancho: 33.3, alto: 33.3 });
  });

  it.each([
    ['sin zona', undefined],
    ['nula', null],
    ['incompleta', { x: 0.1 }],
    ['con NaN', z(Number.NaN, 0, 0.1, 0.1)],
    ['fuera de la foto', z(0.9, 0.9, 0.5, 0.5)],
    ['sin ancho', z(0.1, 0.1, 0, 0.2)],
    ['negativa', z(-0.1, 0.1, 0.2, 0.2)],
  ])('una zona %s no se dibuja', (_n, zona) => {
    expect(rectanguloEnPixeles(zona, 400, 300)).toBeNull();
  });

  it.each([
    [0, 300],
    [400, 0],
    [-5, 300],
    [Number.NaN, 300],
    [400, Number.POSITIVE_INFINITY],
  ])('una foto de %s × %s no se dibuja', (ancho, alto) => {
    expect(rectanguloEnPixeles(z(0.1, 0.1, 0.2, 0.2), ancho, alto)).toBeNull();
  });
});

describe('posicionRotulo', () => {
  it('va justo ENCIMA de la zona, alineado a su borde izquierdo', () => {
    expect(posicionRotulo(z(0.1, 0.5, 0.2, 0.2), 400, 200, 22)).toEqual({ izquierda: 40, arriba: 78 });
  });

  it('si no cabe arriba (la zona toca el borde superior) va DENTRO de la zona, abajo del borde', () => {
    expect(posicionRotulo(z(0.1, 0, 0.2, 0.2), 400, 200, 22)).toEqual({ izquierda: 40, arriba: 2 });
  });

  it('una zona pegada a la derecha no empuja el rótulo fuera de la foto (queda a un 40 % del ancho como mucho)', () => {
    expect(posicionRotulo(z(0.8, 0.5, 0.2, 0.2), 400, 200, 22)).toEqual({ izquierda: 160, arriba: 78 });
  });

  it('una zona inválida no tiene rótulo', () => {
    expect(posicionRotulo(z(2, 0, 1, 1), 400, 200, 22)).toBeNull();
    expect(posicionRotulo(undefined, 400, 200, 22)).toBeNull();
    expect(posicionRotulo(z(0.1, 0.1, 0.1, 0.1), 0, 200, 22)).toBeNull();
  });
});
