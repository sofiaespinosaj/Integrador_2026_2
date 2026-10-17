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
} from './imagenes-sinteticas.js';

// HU13 · T13 · RNF-07. Imágenes generadas por código (sin fotos reales ni descargas) para probar las métricas de calidad.
// Estas pruebas verifican que cada imagen tiene la ESTADÍSTICA que el nombre promete, con medidas simples e independientes.
const luma = (img: ImagenRGBA, i: number) =>
  (299 * img.datos[i * 4] + 587 * img.datos[i * 4 + 1] + 114 * img.datos[i * 4 + 2]) / 1000;

function gradienteMedio(img: ImagenRGBA): number {
  let suma = 0;
  let cuenta = 0;
  for (let y = 0; y < img.alto; y += 1) {
    for (let x = 0; x < img.ancho - 1; x += 1) {
      suma += Math.abs(luma(img, y * img.ancho + x + 1) - luma(img, y * img.ancho + x));
      cuenta += 1;
    }
  }
  return suma / cuenta;
}
function gradienteMaximo(img: ImagenRGBA): number {
  let max = 0;
  for (let y = 0; y < img.alto; y += 1) {
    for (let x = 0; x < img.ancho - 1; x += 1) {
      max = Math.max(max, Math.abs(luma(img, y * img.ancho + x + 1) - luma(img, y * img.ancho + x)));
    }
  }
  return max;
}
const fraccion = (img: ImagenRGBA, condicion: (l: number) => boolean) => {
  let c = 0;
  for (let i = 0; i < img.ancho * img.alto; i += 1) if (condicion(luma(img, i))) c += 1;
  return c / (img.ancho * img.alto);
};
const fraccionDistintaDe = (img: ImagenRGBA, color: [number, number, number]) => {
  let c = 0;
  for (let i = 0; i < img.ancho * img.alto; i += 1) {
    if (img.datos[i * 4] !== color[0] || img.datos[i * 4 + 1] !== color[1] || img.datos[i * 4 + 2] !== color[2]) c += 1;
  }
  return c / (img.ancho * img.alto);
};

describe('crearImagen', () => {
  it('crea ancho × alto × 4 bytes RGBA, opacos', () => {
    const img = crearImagen(5, 3, () => [10, 20, 30]);
    expect(img.datos).toHaveLength(5 * 3 * 4);
    expect([img.datos[0], img.datos[1], img.datos[2], img.datos[3]]).toEqual([10, 20, 30, 255]);
  });

  it.each([
    [0, 5],
    [5, 0],
    [-1, 5],
    [2.5, 5],
    [5, Number.NaN],
  ])('rechaza dimensiones no válidas (%s × %s)', (a, b) => {
    expect(() => crearImagen(a, b, () => [0, 0, 0])).toThrow();
  });

  it('recorta cada canal al rango 0 a 255 y lo redondea', () => {
    const img = crearImagen(1, 1, () => [-20, 300.6, 12.4]);
    expect([img.datos[0], img.datos[1], img.datos[2]]).toEqual([0, 255, 12]);
  });
});

describe('texturaNitida', () => {
  const img = texturaNitida(320, 240, 7);

  it('tiene el tamaño pedido', () => {
    expect([img.ancho, img.alto, img.datos.length]).toEqual([320, 240, 320 * 240 * 4]);
  });

  it('es determinista: la misma semilla da los mismos bytes; otra semilla, otros', () => {
    expect(texturaNitida(64, 48, 7).datos).toEqual(texturaNitida(64, 48, 7).datos);
    expect(texturaNitida(64, 48, 7).datos).not.toEqual(texturaNitida(64, 48, 8).datos);
  });

  it('tiene bordes fuertes por todas partes (gradiente medio alto)', () => {
    expect(gradienteMedio(img)).toBeGreaterThan(40);
  });

  it('usa todo el rango de luminancia: ni oscura ni quemada', () => {
    expect(fraccion(img, (l) => l < 20)).toBeLessThan(0.1);
    expect(fraccion(img, (l) => l > 235)).toBeLessThan(0.1);
  });
});

describe('borrosa', () => {
  const nitida = texturaNitida(320, 240, 7);
  const difusa = borrosa(nitida, 4, 3);

  it('conserva el tamaño y no modifica la imagen de entrada', () => {
    const copia = Uint8Array.from(nitida.datos);
    borrosa(nitida, 4, 3);
    expect(nitida.datos).toEqual(copia);
    expect([difusa.ancho, difusa.alto]).toEqual([320, 240]);
  });

  it('la textura borrosa tiene un gradiente muy menor que la nítida (menos del 15 %)', () => {
    expect(gradienteMedio(difusa)).toBeLessThan(gradienteMedio(nitida) * 0.15);
  });

  it('más pasadas o más radio, más borrosa', () => {
    expect(gradienteMedio(borrosa(nitida, 6, 4))).toBeLessThan(gradienteMedio(borrosa(nitida, 2, 1)));
  });

  it('un radio 0 devuelve una copia igual', () => {
    expect(borrosa(nitida, 0, 3).datos).toEqual(nitida.datos);
  });
});

describe('superficieLisa y superficieLisaNitida', () => {
  it('superficieLisa es de un solo color en todos los píxeles', () => {
    const img = superficieLisa(200, 150, [240, 240, 240]);
    expect(fraccionDistintaDe(img, [240, 240, 240])).toBe(0);
    expect(gradienteMaximo(img)).toBe(0);
  });

  it('superficieLisaNitida: casi todo es liso, pero tiene bordes duros reales', () => {
    const img = superficieLisaNitida(640, 480, [240, 240, 240]);
    const distinta = fraccionDistintaDe(img, [240, 240, 240]);
    expect(distinta).toBeGreaterThan(0.03);
    expect(distinta).toBeLessThan(0.25);
    expect(gradienteMaximo(img)).toBeGreaterThan(100);
    expect(gradienteMedio(img)).toBeLessThan(15);
  });

  it('superficieLisaNitida con un color oscuro (carro negro) también tiene bordes duros', () => {
    const img = superficieLisaNitida(640, 480, [15, 15, 18]);
    expect(gradienteMaximo(img)).toBeGreaterThan(60);
  });

  it('la fracción con detalle es configurable', () => {
    const poca = superficieLisaNitida(640, 480, [200, 200, 200], 0.04);
    const mucha = superficieLisaNitida(640, 480, [200, 200, 200], 0.3);
    expect(fraccionDistintaDe(poca, [200, 200, 200])).toBeLessThan(fraccionDistintaDe(mucha, [200, 200, 200]));
  });
});

describe('bordeNitidoAislado', () => {
  it('un único recuadro nítido sobre fondo liso: ocupa poco y tiene bordes duros', () => {
    const img = bordeNitidoAislado(640, 480, [230, 230, 230]);
    const distinta = fraccionDistintaDe(img, [230, 230, 230]);
    expect(distinta).toBeGreaterThan(0);
    expect(distinta).toBeLessThan(0.05);
    expect(gradienteMaximo(img)).toBeGreaterThan(100);
  });
});

describe('oscura y quemada', () => {
  it('oscura: casi todos los píxeles por debajo de 20 de luminancia, pero con textura', () => {
    const img = oscura(320, 240, 3);
    expect(fraccion(img, (l) => l < 20)).toBeGreaterThan(0.95);
    expect(gradienteMaximo(img)).toBeGreaterThan(3);
  });

  it('quemada: casi todos los píxeles por encima de 235 de luminancia, pero con textura', () => {
    const img = quemada(320, 240, 3);
    expect(fraccion(img, (l) => l > 235)).toBeGreaterThan(0.95);
    expect(gradienteMaximo(img)).toBeGreaterThan(3);
  });
});
