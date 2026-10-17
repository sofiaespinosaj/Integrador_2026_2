import {
  borrosa,
  bordeNitidoAislado,
  crearImagen,
  oscura,
  quemada,
  superficieLisa,
  superficieLisaNitida,
  texturaNitida,
  type ImagenRGBA,
} from '../testing/imagenes-sinteticas.js';
import {
  aGris,
  evaluarCalidad,
  medirNitidez,
  percentil,
  reducirA,
  varianzasLaplacianoPorTesela,
} from './metricas-imagen.js';
import { UMBRALES_CALIDAD } from './umbrales-calidad.js';

// HU13 · T14 · RF-16, RF-18, RF-19. Métricas clásicas y deterministas sobre píxeles (sin IA). Las imágenes son sintéticas y se
// generan por código. Los casos de la tabla de calidad de requirements.md y los BORDES de cada umbral (justo debajo, igual y
// justo encima) se prueban aquí. Los umbrales son PROVISIONALES: si se calibran, estos números cambian, no la estructura.
const cache = new Map<string, ImagenRGBA>();
const textura = (ancho: number, alto: number): ImagenRGBA => {
  const clave = `${ancho}x${alto}`;
  if (!cache.has(clave)) cache.set(clave, texturaNitida(ancho, alto, 11));
  return cache.get(clave)!;
};
const codigos = (r: { problemas: readonly { codigo: string }[] }) => r.problemas.map((p) => p.codigo);

// Imagen 1024 × 768 (el tamaño de trabajo: no se reduce, así las fracciones son exactas) con las primeras `filas` filas en gris `v`
// y el resto con textura mediana (luminancia 30 a 225: ni oscura ni quemada).
function conBandaSuperior(filas: number, v: number): ImagenRGBA {
  const base = textura(1024, 768);
  return crearImagen(1024, 768, (x, y) => {
    if (y < filas) return [v, v, v];
    const p = (y * 1024 + x) * 4;
    return [base.datos[p], base.datos[p + 1], base.datos[p + 2]];
  });
}

// Tablero de ajedrez de píxeles con diferencia `d`: el Laplaciano vale ±4d en todas partes, así que su varianza es 16·d².
const tablero = (ancho: number, alto: number, d: number) => crearImagen(ancho, alto, (x, y) => ((x + y) % 2 === 0 ? [100, 100, 100] : [100 + d, 100 + d, 100 + d]));

// Fondo gris liso con bloques de teselas (64 px) de detalle fuerte en las posiciones dadas [columna, fila].
function conTeselasNitidas(posiciones: Array<[number, number]>): ImagenRGBA {
  const nitidas = new Set(posiciones.map(([c, f]) => `${c},${f}`));
  return crearImagen(1024, 768, (x, y) => {
    if (!nitidas.has(`${Math.floor(x / 64)},${Math.floor(y / 64)}`)) return [128, 128, 128];
    return (x + y) % 2 === 0 ? [108, 108, 108] : [148, 148, 148];
  });
}

describe('aGris', () => {
  it('pondera 0,299 R + 0,587 G + 0,114 B', () => {
    const rgba = Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
    const g = aGris(rgba, 4, 1);
    expect(g.datos[0]).toBeCloseTo(76.245, 3);
    expect(g.datos[1]).toBeCloseTo(149.685, 3);
    expect(g.datos[2]).toBeCloseTo(29.07, 3);
    expect(g.datos[3]).toBeCloseTo(255, 6);
  });

  it('un gris (v, v, v) vale exactamente v', () => {
    const g = aGris(Uint8Array.from([20, 20, 20, 255, 19, 19, 19, 255]), 2, 1);
    expect([g.datos[0], g.datos[1]]).toEqual([20, 19]);
  });
});

describe('reducirA (tamaño de trabajo)', () => {
  it('no amplía: si el lado largo ya es menor o igual, devuelve las mismas dimensiones', () => {
    const g = aGris(textura(1024, 768).datos, 1024, 768);
    const r = reducirA(g, 1024);
    expect([r.ancho, r.alto]).toEqual([1024, 768]);
    const chica = aGris(textura(640, 480).datos, 640, 480);
    expect([reducirA(chica, 1024).ancho, reducirA(chica, 1024).alto]).toEqual([640, 480]);
  });

  it('reduce el lado largo exactamente al objetivo y conserva la proporción', () => {
    const g = aGris(superficieLisa(2048, 1024, [10, 10, 10]).datos, 2048, 1024);
    const r = reducirA(g, 1024);
    expect([r.ancho, r.alto]).toEqual([1024, 512]);
    const v = aGris(superficieLisa(1000, 2000, [10, 10, 10]).datos, 1000, 2000);
    expect([reducirA(v, 1024).ancho, reducirA(v, 1024).alto]).toEqual([512, 1024]);
  });

  it('promedia por área: un tablero de 1 px se reduce a su media', () => {
    const g = aGris(tablero(2048, 2, 100).datos, 2048, 2);
    const r = reducirA(g, 1024);
    for (let i = 0; i < r.datos.length; i += 1) expect(r.datos[i]).toBeCloseTo(150, 4);
  });

  it('un color liso sigue igual tras reducir (con razón no entera también)', () => {
    const g = aGris(superficieLisa(1280, 720, [77, 77, 77]).datos, 1280, 720);
    const r = reducirA(g, 1024);
    expect([r.ancho, r.alto]).toEqual([1024, 576]);
    let desvio = 0;
    for (let i = 0; i < r.datos.length; i += 1) desvio = Math.max(desvio, Math.abs(r.datos[i] - 77));
    expect(desvio).toBeLessThan(1e-4);
  });
});

describe('percentil (por rango más cercano)', () => {
  const uno_a_cien = Array.from({ length: 100 }, (_, i) => i + 1);
  it('p95 de 1 a 100 es 95; p100 es el máximo; p1 es 1', () => {
    expect(percentil(uno_a_cien, 95)).toBe(95);
    expect(percentil(uno_a_cien, 100)).toBe(100);
    expect(percentil(uno_a_cien, 1)).toBe(1);
  });
  it('p0 devuelve el mínimo y una lista vacía devuelve 0', () => {
    expect(percentil(uno_a_cien, 0)).toBe(1);
    expect(percentil([], 95)).toBe(0);
  });
  it('no depende del orden de entrada y no modifica la lista', () => {
    const desordenada = [5, 1, 4, 2, 3];
    expect(percentil(desordenada, 80)).toBe(4);
    expect(desordenada).toEqual([5, 1, 4, 2, 3]);
  });
});

describe('varianzasLaplacianoPorTesela', () => {
  it('solo cuenta teselas completas', () => {
    const g = aGris(superficieLisa(200, 130, [50, 50, 50]).datos, 200, 130);
    expect(varianzasLaplacianoPorTesela(g, 64)).toHaveLength(3 * 2);
  });
  it('una imagen más chica que una tesela no produce ninguna', () => {
    const g = aGris(superficieLisa(50, 50, [50, 50, 50]).datos, 50, 50);
    expect(varianzasLaplacianoPorTesela(g, 64)).toEqual([]);
  });
  it('una superficie lisa tiene varianza 0 en todas las teselas', () => {
    const g = aGris(superficieLisa(256, 256, [200, 200, 200]).datos, 256, 256);
    expect(varianzasLaplacianoPorTesela(g, 64).every((v) => v === 0)).toBe(true);
  });
  it('el tablero con diferencia d tiene varianza 16·d² (d = 2 → 64) en las teselas interiores', () => {
    const g = aGris(tablero(256, 256, 2).datos, 256, 256);
    const v = varianzasLaplacianoPorTesela(g, 64);
    expect(v.filter((x) => Math.abs(x - 64) < 1e-9).length).toBeGreaterThanOrEqual(4); // las 4 teselas centrales
  });
});

describe('medirNitidez: el percentil por teselas', () => {
  it('diez teselas con detalle de 192 bastan (p95 las alcanza); nueve no', () => {
    const diez = conTeselasNitidas([[5, 4], [6, 4], [7, 4], [8, 4], [9, 4], [5, 5], [6, 5], [7, 5], [8, 5], [9, 5]]);
    const nueve = conTeselasNitidas([[5, 4], [6, 4], [7, 4], [8, 4], [9, 4], [5, 5], [6, 5], [7, 5], [8, 5]]);
    const m10 = medirNitidez(aGris(diez.datos, 1024, 768), UMBRALES_CALIDAD);
    const m9 = medirNitidez(aGris(nueve.datos, 1024, 768), UMBRALES_CALIDAD);
    expect(m10.teselas).toBe(192);
    expect(m10.nitidez).toBeGreaterThan(1000);
    expect(m9.nitidez).toBeLessThan(60);
    expect(m9.maxVarianza).toBeGreaterThan(1000); // hay detalle, pero en menos del 5 % de las teselas
  });
});

describe('evaluarCalidad · tabla de casos de calidad', () => {
  it('Nítida y bien expuesta (1280 × 720, apaisada) → aceptable, sin problemas', () => {
    const r = evaluarCalidad(textura(1280, 720), 'apaisada');
    expect(r.aceptable).toBe(true);
    expect(r.problemas).toEqual([]);
    expect(r.fallaDura).toBeNull();
    expect(r.metricas.ladoLargo).toBe(1280);
    expect(r.metricas.ladoCorto).toBe(720);
  });

  it('Borrosa con textura → BORROSA (advertencia, no falla dura)', () => {
    const r = evaluarCalidad(borrosa(textura(1280, 720), 4, 3), 'apaisada');
    expect(codigos(r)).toContain('BORROSA');
    expect(r.aceptable).toBe(false);
    expect(r.fallaDura).toBeNull();
    expect(r.problemas.find((p) => p.codigo === 'BORROSA')?.texto).toBe('Se ve borrosa. Sostén firme el celular y repite.');
  });

  it('Oscura → OSCURA', () => {
    const r = evaluarCalidad(oscura(1280, 720, 5), 'apaisada');
    expect(codigos(r)).toContain('OSCURA');
    expect(r.aceptable).toBe(false);
    expect(r.metricas.oscuros).toBeGreaterThan(0.95);
  });

  it('Quemada → QUEMADA', () => {
    const r = evaluarCalidad(quemada(1280, 720, 5), 'apaisada');
    expect(codigos(r)).toContain('QUEMADA');
    expect(r.metricas.claros).toBeGreaterThan(0.95);
  });

  it('Pequeña (lado largo 1000) → RESOLUCION_BAJA, no es falla dura', () => {
    const r = evaluarCalidad(textura(1000, 750), 'apaisada');
    expect(codigos(r)).toContain('RESOLUCION_BAJA');
    expect(r.fallaDura).toBeNull();
  });

  it('Muy pequeña (lado largo 700) → falla dura FOTO_MUY_PEQUENA y no se mide lo demás', () => {
    const r = evaluarCalidad(textura(700, 525), 'apaisada');
    expect(r.fallaDura?.codigo).toBe('FOTO_MUY_PEQUENA');
    expect(r.aceptable).toBe(false);
    expect(codigos(r)).toEqual(['FOTO_MUY_PEQUENA']);
    expect(r.metricas.nitidez).toBeNull();
  });

  it('Orientación incorrecta: vertical con un ángulo apaisado → ORIENTACION con el texto «horizontal»', () => {
    const r = evaluarCalidad(textura(720, 1280), 'apaisada');
    expect(r.problemas.find((p) => p.codigo === 'ORIENTACION')?.texto).toBe('Gira el celular en horizontal.');
  });

  it('Orientación: apaisada con un ángulo vertical → texto «vertical»; con «cualquiera» nunca avisa', () => {
    const horizontal = textura(1280, 720);
    expect(evaluarCalidad(horizontal, 'vertical').problemas.find((p) => p.codigo === 'ORIENTACION')?.texto).toBe('Gira el celular en vertical.');
    expect(codigos(evaluarCalidad(horizontal, 'cualquiera'))).not.toContain('ORIENTACION');
    expect(codigos(evaluarCalidad(textura(720, 1280), 'cualquiera'))).not.toContain('ORIENTACION');
    expect(codigos(evaluarCalidad(textura(720, 1280), 'vertical'))).not.toContain('ORIENTACION');
  });

  it('Superficie lisa nítida (capó gris claro bien enfocado) → NO se marca borrosa ni sin detalle', () => {
    const r = evaluarCalidad(superficieLisaNitida(1280, 720, [200, 200, 200]), 'apaisada');
    expect(codigos(r)).not.toContain('BORROSA');
    expect(codigos(r)).not.toContain('SIN_DETALLE');
    expect(r.aceptable).toBe(true);
  });

  it('Superficie lisa nítida de un carro negro → no se marca borrosa (la exposición se ve en la calibración)', () => {
    const r = evaluarCalidad(superficieLisaNitida(1280, 720, [15, 15, 18]), 'apaisada');
    expect(codigos(r)).not.toContain('BORROSA');
    expect(codigos(r)).not.toContain('SIN_DETALLE');
  });

  it('Borde nítido aislado sobre fondo liso → NO se marca borroso', () => {
    const r = evaluarCalidad(bordeNitidoAislado(1280, 720, [200, 200, 200]), 'apaisada');
    expect(codigos(r)).not.toContain('BORROSA');
    expect(codigos(r)).not.toContain('SIN_DETALLE');
  });

  it('Sin detalle (superficie lisa sin ningún borde) → SIN_DETALLE, y no «borrosa»', () => {
    const r = evaluarCalidad(superficieLisa(1280, 720, [200, 200, 200]), 'apaisada');
    expect(codigos(r)).toContain('SIN_DETALLE');
    expect(codigos(r)).not.toContain('BORROSA');
    expect(r.problemas.find((p) => p.codigo === 'SIN_DETALLE')?.texto).toBe('No se distingue detalle. Acércate o muestra otra parte.');
  });

  it('Varias advertencias a la vez, en un orden estable', () => {
    const r = evaluarCalidad(borrosa(oscura(1000, 750, 2), 4, 3), 'vertical');
    expect(codigos(r)).toEqual(expect.arrayContaining(['RESOLUCION_BAJA', 'ORIENTACION', 'OSCURA']));
    const orden = ['RESOLUCION_BAJA', 'ORIENTACION', 'OSCURA', 'QUEMADA', 'BORROSA', 'SIN_DETALLE'];
    const idx = codigos(r).map((c) => orden.indexOf(c));
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });

  it('las métricas son números finitos (nunca NaN) cuando se miden', () => {
    const m = evaluarCalidad(textura(1280, 720), 'apaisada').metricas;
    for (const v of [m.ancho, m.alto, m.ladoLargo, m.ladoCorto, m.nitidez, m.maxVarianza, m.oscuros, m.claros, m.ratio]) {
      expect(Number.isFinite(v)).toBe(true);
    }
  });
});

describe('evaluarCalidad · bordes de cada umbral (justo debajo, igual y justo encima)', () => {
  describe('resolución: lado largo 800 (falla dura) y 1280 (advertencia)', () => {
    it.each([
      [799, true],
      [800, false],
    ])('lado largo %i → falla dura: %s', (largo, dura) => {
      const r = evaluarCalidad(textura(largo, Math.round(largo * 0.75)), 'apaisada');
      expect(r.fallaDura !== null).toBe(dura);
    });

    it.each([
      [1279, true],
      [1280, false],
      [1281, false],
    ])('lado largo %i → RESOLUCION_BAJA: %s', (largo, avisa) => {
      const r = evaluarCalidad(textura(largo, Math.round(largo * 0.5625)), 'apaisada');
      expect(codigos(r).includes('RESOLUCION_BAJA')).toBe(avisa);
    });

    it('usa el lado largo también en una foto vertical (960 × 1280)', () => {
      const r = evaluarCalidad(textura(960, 1280), 'cualquiera');
      expect(r.metricas.ladoLargo).toBe(1280);
      expect(codigos(r)).not.toContain('RESOLUCION_BAJA');
    });
  });

  describe('orientación: relación 1,1', () => {
    it.each([
      [1099, 1000, true],
      [1100, 1000, false],
      [1101, 1000, false],
      [1000, 1000, true],
    ])('apaisada %i × %i → avisa: %s', (ancho, alto, avisa) => {
      expect(codigos(evaluarCalidad(textura(ancho, alto), 'apaisada')).includes('ORIENTACION')).toBe(avisa);
    });

    it.each([
      [1000, 1099, true],
      [1000, 1100, false],
      [1000, 1101, false],
    ])('vertical %i × %i → avisa: %s', (ancho, alto, avisa) => {
      expect(codigos(evaluarCalidad(textura(ancho, alto), 'vertical')).includes('ORIENTACION')).toBe(avisa);
    });
  });

  describe('exposición: más del 40 % oscuro y más del 25 % claro (1024 × 768, fracciones exactas)', () => {
    it.each([
      [307, false], // 39,97 %
      [308, true], // 40,10 %
    ])('%i filas oscuras → OSCURA: %s', (filas, avisa) => {
      expect(codigos(evaluarCalidad(conBandaSuperior(filas, 10), 'apaisada')).includes('OSCURA')).toBe(avisa);
    });

    it('exactamente el 40 % (307,2 filas no existe) — 0,4 sería «igual» y no avisa: se comprueba con el umbral fijado a la fracción', () => {
      const r = evaluarCalidad(conBandaSuperior(307, 10), 'apaisada', { ...UMBRALES_CALIDAD, maxOscuros: 307 / 768 });
      expect(codigos(r)).not.toContain('OSCURA');
      const r2 = evaluarCalidad(conBandaSuperior(307, 10), 'apaisada', { ...UMBRALES_CALIDAD, maxOscuros: 306.99 / 768 });
      expect(codigos(r2)).toContain('OSCURA');
    });

    it.each([
      [192, false], // exactamente 25 %
      [193, true], // 25,13 %
    ])('%i filas claras → QUEMADA: %s', (filas, avisa) => {
      expect(codigos(evaluarCalidad(conBandaSuperior(filas, 250), 'apaisada')).includes('QUEMADA')).toBe(avisa);
    });

    it.each([
      [19, true], // luminancia 19 < 20: oscuro
      [20, false], // luminancia 20: no es oscuro (estricto)
    ])('mitad de la imagen con luminancia %i → OSCURA: %s', (v, avisa) => {
      expect(codigos(evaluarCalidad(conBandaSuperior(384, v), 'apaisada')).includes('OSCURA')).toBe(avisa);
    });

    it.each([
      [235, false], // luminancia 235: no es claro (estricto)
      [236, true],
    ])('el 30 % de la imagen con luminancia %i → QUEMADA: %s', (v, avisa) => {
      expect(codigos(evaluarCalidad(conBandaSuperior(231, v), 'apaisada')).includes('QUEMADA')).toBe(avisa);
    });
  });

  describe('nitidez: tablero con varianza exacta 64 (d = 2) y umbral variable', () => {
    const img = tablero(1024, 768, 2);
    it.each([
      [63.9999, false],
      [64, false], // igual: pasa
      [64.0001, true], // justo encima del valor medido: borrosa
    ])('nitidezMin = %s → BORROSA: %s', (min, borrosaEsperado) => {
      const r = evaluarCalidad(img, 'apaisada', { ...UMBRALES_CALIDAD, nitidezMin: min, sinDetalleMax: 1 });
      expect(codigos(r).includes('BORROSA')).toBe(borrosaEsperado);
      expect(r.metricas.nitidez).toBeCloseTo(64, 9);
    });

    it('con los umbrales provisionales (nitidezMin 150): d = 4 (varianza 256) pasa; d = 3 (144) y d = 1 (16) son borrosas', () => {
      expect(codigos(evaluarCalidad(tablero(1024, 768, 4), 'apaisada'))).not.toContain('BORROSA');
      expect(codigos(evaluarCalidad(tablero(1024, 768, 3), 'apaisada'))).toContain('BORROSA');
      expect(codigos(evaluarCalidad(tablero(1024, 768, 1), 'apaisada'))).toContain('BORROSA');
    });
  });

  describe('sin detalle: la mayor varianza de teselas frente a sinDetalleMax', () => {
    const img = tablero(1024, 768, 2); // varianza máxima 64
    it.each([
      [63.9999, false],
      [64, false],
      [64.0001, true],
    ])('sinDetalleMax = %s → SIN_DETALLE: %s', (max, avisa) => {
      const r = evaluarCalidad(img, 'apaisada', { ...UMBRALES_CALIDAD, sinDetalleMax: max, nitidezMin: 1 });
      expect(codigos(r).includes('SIN_DETALLE')).toBe(avisa);
    });
  });

  it('SIN_DETALLE y BORROSA nunca salen juntas', () => {
    for (const img of [superficieLisa(1280, 720, [200, 200, 200]), borrosa(textura(1280, 720), 4, 3), tablero(1024, 768, 1)]) {
      const c = codigos(evaluarCalidad(img, 'apaisada'));
      expect(c.includes('SIN_DETALLE') && c.includes('BORROSA')).toBe(false);
    }
  });
});
