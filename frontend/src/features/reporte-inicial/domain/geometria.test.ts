import { describe, expect, it } from 'vitest';
import { posicionInsignia, rectanguloEnPixeles, rectanguloVisible } from './geometria';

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

describe('rectanguloVisible: una zona diminuta se dibuja con un tamaño mínimo para que se vea', () => {
  it('una zona grande queda igual', () => {
    expect(rectanguloVisible(z(0.1, 0.2, 0.3, 0.4), 400, 200, 28)).toEqual({ x: 40, y: 40, ancho: 120, alto: 80 });
  });

  it('una zona diminuta se agranda hasta el mínimo, centrada en la zona', () => {
    expect(rectanguloVisible(z(0.5, 0.5, 0.03, 0.03), 400, 300, 28)).toEqual({ x: 192, y: 140.5, ancho: 28, alto: 28 });
  });

  it('solo se agranda la dimensión que no llega al mínimo', () => {
    expect(rectanguloVisible(z(0.2, 0.2, 0.5, 0.02), 400, 300, 28)).toEqual({ x: 80, y: 49, ancho: 200, alto: 28 });
  });

  it('pegada a un borde no se sale de la foto', () => {
    expect(rectanguloVisible(z(0, 0, 0.02, 0.02), 400, 300, 28)).toEqual({ x: 0, y: 0, ancho: 28, alto: 28 });
    expect(rectanguloVisible(z(0.98, 0.5, 0.02, 0.02), 400, 300, 28)).toEqual({ x: 372, y: 139, ancho: 28, alto: 28 });
  });

  it('en una foto más pequeña que el mínimo, el mínimo se limita a la foto', () => {
    expect(rectanguloVisible(z(0.4, 0.4, 0.1, 0.1), 20, 20, 28)).toEqual({ x: 0, y: 0, ancho: 20, alto: 20 });
  });

  it('una zona o una foto inválida no se dibuja', () => {
    expect(rectanguloVisible(z(2, 0, 1, 1), 400, 300, 28)).toBeNull();
    expect(rectanguloVisible(undefined, 400, 300, 28)).toBeNull();
    expect(rectanguloVisible(z(0.1, 0.1, 0.1, 0.1), 0, 300, 28)).toBeNull();
  });
});

describe('posicionInsignia: el círculo con el número va en la esquina superior izquierda de la zona', () => {
  it('centrado en la esquina de la zona visible', () => {
    expect(posicionInsignia(z(0.1, 0.5, 0.2, 0.2), 400, 200, 24)).toEqual({ izquierda: 28, arriba: 88 });
  });

  it('sin salirse de la foto: una zona en la esquina de la foto deja la insignia en (0, 0)', () => {
    expect(posicionInsignia(z(0, 0, 0.2, 0.2), 400, 200, 24)).toEqual({ izquierda: 0, arriba: 0 });
  });

  it('pegada a la derecha queda dentro de la foto', () => {
    const p = posicionInsignia(z(0.97, 0.5, 0.03, 0.03), 400, 200, 24);
    expect(p).not.toBeNull();
    expect(p!.izquierda + 24).toBeLessThanOrEqual(400);
    expect(p!.arriba + 24).toBeLessThanOrEqual(200);
  });

  it('una zona inválida no tiene insignia', () => {
    expect(posicionInsignia(z(2, 0, 1, 1), 400, 200, 24)).toBeNull();
    expect(posicionInsignia(undefined, 400, 200, 24)).toBeNull();
    expect(posicionInsignia(z(0.1, 0.1, 0.1, 0.1), 0, 200, 24)).toBeNull();
  });
});
