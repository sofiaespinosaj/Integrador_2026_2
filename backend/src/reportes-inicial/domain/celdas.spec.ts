import { CELDAS_IA, celdaDelPunto, leerCelda, zonaDeCelda } from './celdas.js';

// HU15 · D10 · RH15-14 — La IA ubica con una celda de una cuadrícula 3×3 de la IMAGEN (no con coordenadas). El servidor la convierte a la zona que guarda la base,
// con las MISMAS franjas que la app (formulario.ts): inicios 0 · 0,3333 · 0,6667 y anchos 0,3333 · 0,3334 · 0,3333.
describe('CELDAS_IA', () => {
  it('son las 9 celdas del diseño, de izquierda a derecha y de arriba abajo', () => {
    expect([...CELDAS_IA]).toEqual(['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right']);
  });
});

describe('zonaDeCelda', () => {
  it.each([
    ['top-left', { x: 0, y: 0, ancho: 0.3333, alto: 0.3333 }],
    ['top', { x: 0.3333, y: 0, ancho: 0.3334, alto: 0.3333 }],
    ['top-right', { x: 0.6667, y: 0, ancho: 0.3333, alto: 0.3333 }],
    ['left', { x: 0, y: 0.3333, ancho: 0.3333, alto: 0.3334 }],
    ['center', { x: 0.3333, y: 0.3333, ancho: 0.3334, alto: 0.3334 }],
    ['right', { x: 0.6667, y: 0.3333, ancho: 0.3333, alto: 0.3334 }],
    ['bottom-left', { x: 0, y: 0.6667, ancho: 0.3333, alto: 0.3333 }],
    ['bottom', { x: 0.3333, y: 0.6667, ancho: 0.3334, alto: 0.3333 }],
    ['bottom-right', { x: 0.6667, y: 0.6667, ancho: 0.3333, alto: 0.3333 }],
  ] as const)('%s → la zona del diseño', (celda, zona) => {
    expect(zonaDeCelda(celda)).toEqual(zona);
  });

  it('las 9 zonas cumplen lo que exige la base: dentro de 0–1, ancho y alto > 0, y cubren la imagen sin huecos', () => {
    for (const c of CELDAS_IA) {
      const z = zonaDeCelda(c);
      expect(z.x).toBeGreaterThanOrEqual(0);
      expect(z.y).toBeGreaterThanOrEqual(0);
      expect(z.ancho).toBeGreaterThan(0);
      expect(z.alto).toBeGreaterThan(0);
      expect(z.x + z.ancho).toBeLessThanOrEqual(1 + 1e-9);
      expect(z.y + z.alto).toBeLessThanOrEqual(1 + 1e-9);
    }
    const area = CELDAS_IA.reduce((s, c) => s + zonaDeCelda(c).ancho * zonaDeCelda(c).alto, 0);
    expect(area).toBeCloseTo(1, 3);
  });
});

describe('leerCelda', () => {
  it('acepta las 9 celdas', () => {
    for (const c of CELDAS_IA) expect(leerCelda(c)).toBe(c);
  });

  it('tolera mayúsculas, espacios alrededor y «top left» o «top_left»', () => {
    expect(leerCelda('TOP-LEFT')).toBe('top-left');
    expect(leerCelda('  Bottom Right ')).toBe('bottom-right');
    expect(leerCelda('top_right')).toBe('top-right');
    expect(leerCelda('CENTER')).toBe('center');
  });

  it('lo que no es una de las 9 celdas es null: nunca se adivina', () => {
    for (const raro of ['', '  ', 'middle', 'centre', 'arriba', 'top-lef', 'top-left-bottom', 'toString', '__proto__', 'constructor', 'a'.repeat(300), null, undefined, 5, true, {}, [], ['top']]) {
      expect(leerCelda(raro), JSON.stringify(raro)).toBeNull();
    }
  });
});

// La regla de «ubicado bien» de design.md §14: la celda del modelo debe ser la que contiene el CENTRO de la caja de la verdad. Los bordes pertenecen a la celda siguiente.
describe('celdaDelPunto', () => {
  it('cada tercio de la imagen cae en su celda', () => {
    expect(celdaDelPunto(0.1, 0.1)).toBe('top-left');
    expect(celdaDelPunto(0.5, 0.1)).toBe('top');
    expect(celdaDelPunto(0.9, 0.1)).toBe('top-right');
    expect(celdaDelPunto(0.1, 0.5)).toBe('left');
    expect(celdaDelPunto(0.5, 0.5)).toBe('center');
    expect(celdaDelPunto(0.9, 0.5)).toBe('right');
    expect(celdaDelPunto(0.1, 0.9)).toBe('bottom-left');
    expect(celdaDelPunto(0.5, 0.9)).toBe('bottom');
    expect(celdaDelPunto(0.9, 0.9)).toBe('bottom-right');
  });

  it('los bordes de las franjas (0,3333 y 0,6667) pertenecen a la celda siguiente, y 0 y 1 son válidos', () => {
    expect(celdaDelPunto(0.3332, 0.3332)).toBe('top-left');
    expect(celdaDelPunto(0.3333, 0.3333)).toBe('center');
    expect(celdaDelPunto(0.6666, 0.6666)).toBe('center');
    expect(celdaDelPunto(0.6667, 0.6667)).toBe('bottom-right');
    expect(celdaDelPunto(0, 0)).toBe('top-left');
    expect(celdaDelPunto(1, 1)).toBe('bottom-right');
  });

  it('un punto fuera de la imagen o que no es un número no tiene celda (null)', () => {
    for (const [x, y] of [[-0.1, 0.5], [0.5, 1.1], [Number.NaN, 0.5], [0.5, Number.POSITIVE_INFINITY], ['0.5' as unknown as number, 0.5]]) expect(celdaDelPunto(x as number, y as number)).toBeNull();
  });

  it('los ejemplos del Getz y del Nissan de design.md §14: el centro de la caja decide', () => {
    // Getz, portón izquierdo [0.32, 0.42, 0.22, 0.20] → centro (0.43, 0.52) → center
    expect(celdaDelPunto(0.32 + 0.22 / 2, 0.42 + 0.2 / 2)).toBe('center');
    // Nissan, portón derecho [0.68, 0.37, 0.18, 0.29] → centro (0.77, 0.515) → right
    expect(celdaDelPunto(0.68 + 0.18 / 2, 0.37 + 0.29 / 2)).toBe('right');
    // Nissan, parachoques inferior derecho [0.78, 0.72, 0.13, 0.11] → centro (0.845, 0.775) → bottom-right
    expect(celdaDelPunto(0.78 + 0.13 / 2, 0.72 + 0.11 / 2)).toBe('bottom-right');
  });
});
