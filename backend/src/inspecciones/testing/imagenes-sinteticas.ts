// HU13 · T13 — Imágenes SINTÉTICAS generadas por código, solo para pruebas (RNF-07). Nunca fotos reales ni descargas.
// Cada generador es determinista (PRNG con semilla) y devuelve RGBA en memoria; el codificador a JPEG llega con jpeg-js (T18).
// No se importa desde código de producción (la prueba de contrato de fuente excluye esta carpeta).

export interface ImagenRGBA {
  readonly ancho: number;
  readonly alto: number;
  // ancho × alto × 4 bytes (R, G, B, A), por filas, de arriba abajo.
  readonly datos: Uint8Array;
}

export type Color = [number, number, number];

const canal = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

export function crearImagen(ancho: number, alto: number, relleno: (x: number, y: number) => Color): ImagenRGBA {
  if (!Number.isInteger(ancho) || !Number.isInteger(alto) || ancho <= 0 || alto <= 0) {
    throw new Error(`Dimensiones no válidas: ${ancho} × ${alto}`);
  }
  const datos = new Uint8Array(ancho * alto * 4);
  for (let y = 0; y < alto; y += 1) {
    for (let x = 0; x < ancho; x += 1) {
      const [r, g, b] = relleno(x, y);
      const p = (y * ancho + x) * 4;
      datos[p] = canal(r);
      datos[p + 1] = canal(g);
      datos[p + 2] = canal(b);
      datos[p + 3] = 255;
    }
  }
  return { ancho, alto, datos };
}

// PRNG determinista (mulberry32): la misma semilla produce siempre la misma imagen.
function aleatorio(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Ruido gris por píxel en [30, 225]: bordes fuertes por todas partes («textura nítida»).
export function texturaNitida(ancho: number, alto: number, semilla = 1): ImagenRGBA {
  const rnd = aleatorio(semilla);
  return crearImagen(ancho, alto, () => {
    const v = 30 + rnd() * 195;
    return [v, v, v];
  });
}

// Desenfoque de caja separable, `pasadas` veces, con borde replicado. Devuelve una copia; no toca la entrada.
export function borrosa(img: ImagenRGBA, radio: number, pasadas: number): ImagenRGBA {
  let actual = Float32Array.from(img.datos);
  if (radio > 0 && pasadas > 0) {
    const { ancho, alto } = img;
    const tmp = new Float32Array(actual.length);
    const pasada = (origen: Float32Array, destino: Float32Array, horizontal: boolean) => {
      const largo = horizontal ? ancho : alto;
      const lineas = horizontal ? alto : ancho;
      for (let c = 0; c < 3; c += 1) {
        for (let l = 0; l < lineas; l += 1) {
          const idx = (k: number) => (horizontal ? (l * ancho + k) * 4 + c : (k * ancho + l) * 4 + c);
          let suma = 0;
          for (let k = -radio; k <= radio; k += 1) suma += origen[idx(Math.max(0, Math.min(largo - 1, k)))];
          for (let k = 0; k < largo; k += 1) {
            destino[idx(k)] = suma / (2 * radio + 1);
            suma += origen[idx(Math.min(largo - 1, k + radio + 1))] - origen[idx(Math.max(0, k - radio))];
          }
        }
      }
    };
    for (let n = 0; n < pasadas; n += 1) {
      tmp.set(actual);
      pasada(actual, tmp, true);
      const siguiente = Float32Array.from(tmp);
      pasada(tmp, siguiente, false);
      actual = siguiente;
    }
  }
  const datos = new Uint8Array(actual.length);
  for (let i = 0; i < actual.length; i += 1) datos[i] = i % 4 === 3 ? 255 : canal(actual[i]);
  return { ancho: img.ancho, alto: img.alto, datos };
}

// Un solo color en todos los píxeles: nada que enfocar («sin detalle»).
export function superficieLisa(ancho: number, alto: number, color: Color): ImagenRGBA {
  return crearImagen(ancho, alto, () => color);
}

const contraste = (color: Color): Color => {
  const l = (299 * color[0] + 587 * color[1] + 114 * color[2]) / 1000;
  return l > 128 ? [color[0] * 0.35, color[1] * 0.35, color[2] * 0.35] : [color[0] + 120, color[1] + 120, color[2] + 120];
};

// Color liso con una franja de barras de bordes duros (un panel, un emblema, un reflejo): lo que mide la nitidez en un capó
// liso bien enfocado. `fraccionConDetalle` es la altura de la franja respecto de la imagen; las barras cubren la mitad.
export function superficieLisaNitida(ancho: number, alto: number, color: Color, fraccionConDetalle = 0.12): ImagenRGBA {
  const alta = Math.max(1, Math.round(alto * fraccionConDetalle));
  const y0 = Math.floor((alto - alta) / 2);
  const barra = contraste(color);
  return crearImagen(ancho, alto, (x, y) => (y >= y0 && y < y0 + alta && Math.floor(x / 8) % 2 === 1 ? barra : color));
}

// Fondo liso con UN recuadro nítido (≈ 4 % del área): un borde duro aislado.
export function bordeNitidoAislado(ancho: number, alto: number, color: Color): ImagenRGBA {
  const w = Math.max(1, Math.round(ancho * 0.2));
  const h = Math.max(1, Math.round(alto * 0.2));
  const x0 = Math.floor((ancho - w) / 2);
  const y0 = Math.floor((alto - h) / 2);
  const marca = contraste(color);
  return crearImagen(ancho, alto, (x, y) => (x >= x0 && x < x0 + w && y >= y0 && y < y0 + h ? marca : color));
}

// Textura casi negra (0 a 14): subexpuesta pero con detalle.
export function oscura(ancho: number, alto: number, semilla = 1): ImagenRGBA {
  const rnd = aleatorio(semilla);
  return crearImagen(ancho, alto, () => {
    const v = rnd() * 14;
    return [v, v, v];
  });
}

// Textura casi blanca (242 a 255): sobreexpuesta o a contraluz, pero con detalle.
export function quemada(ancho: number, alto: number, semilla = 1): ImagenRGBA {
  const rnd = aleatorio(semilla);
  return crearImagen(ancho, alto, () => {
    const v = 242 + rnd() * 13;
    return [v, v, v];
  });
}
