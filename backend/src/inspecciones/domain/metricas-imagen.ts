import type { Orientacion } from './plantilla-angulos.js';
import { ADVERTENCIAS, FALLAS_DURAS, textoOrientacion, type Problema } from './problemas.js';
import { UMBRALES_CALIDAD } from './umbrales-calidad.js';

// HU13 · T14 — Métricas de calidad de imagen: CLÁSICAS y DETERMINISTAS, sobre píxeles (RF-16, RF-18, RF-19). No hay modelo de IA:
// mide nitidez, exposición, resolución y orientación, y nada más. NO verifica que en la foto «de la trasera» se vea la trasera.
// Funciones puras, sin dependencias: reciben RGBA ya decodificado (el decodificador entra en T18, detrás de un puerto).

export interface ImagenPixeles {
  readonly ancho: number;
  readonly alto: number;
  // ancho × alto × 4 bytes (R, G, B, A).
  readonly datos: ArrayLike<number>;
}

export interface ImagenGris {
  readonly ancho: number;
  readonly alto: number;
  // Luminancia 0-255, ancho × alto valores.
  readonly datos: Float32Array;
}

// Object.freeze infiere tipos literales (p. ej. 0.4): para poder probar otros valores se ensancha cada umbral a number.
export type Umbrales = { readonly [K in keyof typeof UMBRALES_CALIDAD]: number };

// Luminancia Y = 0,299 R + 0,587 G + 0,114 B. Un gris (v, v, v) vale exactamente v.
export function aGris(rgba: ArrayLike<number>, ancho: number, alto: number): ImagenGris {
  const datos = new Float32Array(ancho * alto);
  for (let i = 0; i < datos.length; i += 1) {
    datos[i] = (299 * rgba[i * 4] + 587 * rgba[i * 4 + 1] + 114 * rgba[i * 4 + 2]) / 1000;
  }
  return { ancho, alto, datos };
}

// TAMAÑO DE TRABAJO: reduce por promedio de área hasta que el lado largo mida `objetivo` (no amplía). La varianza del Laplaciano
// depende de la resolución; por eso la nitidez se mide siempre a este tamaño. Las cajas de origen son una partición exacta de la
// imagen, así que un color liso queda igual.
export function reducirA(gris: ImagenGris, objetivo: number): ImagenGris {
  const lado = Math.max(gris.ancho, gris.alto);
  if (lado <= objetivo) return gris;
  const escala = objetivo / lado;
  const nuevoAncho = Math.max(1, Math.round(gris.ancho * escala));
  const nuevoAlto = Math.max(1, Math.round(gris.alto * escala));

  const horizontal = new Float32Array(nuevoAncho * gris.alto);
  for (let y = 0; y < gris.alto; y += 1) {
    for (let x = 0; x < nuevoAncho; x += 1) {
      const x0 = Math.floor((x * gris.ancho) / nuevoAncho);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * gris.ancho) / nuevoAncho));
      let suma = 0;
      for (let k = x0; k < x1; k += 1) suma += gris.datos[y * gris.ancho + k];
      horizontal[y * nuevoAncho + x] = suma / (x1 - x0);
    }
  }
  const datos = new Float32Array(nuevoAncho * nuevoAlto);
  for (let y = 0; y < nuevoAlto; y += 1) {
    const y0 = Math.floor((y * gris.alto) / nuevoAlto);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * gris.alto) / nuevoAlto));
    for (let x = 0; x < nuevoAncho; x += 1) {
      let suma = 0;
      for (let k = y0; k < y1; k += 1) suma += horizontal[k * nuevoAncho + x];
      datos[y * nuevoAncho + x] = suma / (y1 - y0);
    }
  }
  return { ancho: nuevoAncho, alto: nuevoAlto, datos };
}

// Percentil por rango más cercano (p en 0 a 100). Lista vacía → 0. No modifica la entrada.
export function percentil(valores: readonly number[], p: number): number {
  if (valores.length === 0) return 0;
  const ordenados = [...valores].sort((a, b) => a - b);
  const rango = Math.max(1, Math.ceil((p * ordenados.length) / 100));
  return ordenados[Math.min(ordenados.length, rango) - 1];
}

// Varianza del Laplaciano (4 vecinos) de cada tesela COMPLETA de `tesela` × `tesela` px. Los píxeles del borde de la imagen no
// tienen los cuatro vecinos y no cuentan. Imágenes más chicas que una tesela → lista vacía.
export function varianzasLaplacianoPorTesela(gris: ImagenGris, tesela: number): number[] {
  const { ancho, alto, datos } = gris;
  const columnas = Math.floor(ancho / tesela);
  const filas = Math.floor(alto / tesela);
  const varianzas: number[] = [];
  for (let ty = 0; ty < filas; ty += 1) {
    for (let tx = 0; tx < columnas; tx += 1) {
      let suma = 0;
      let sumaCuadrados = 0;
      let cuenta = 0;
      const y0 = Math.max(1, ty * tesela);
      const y1 = Math.min(alto - 1, (ty + 1) * tesela);
      const x0 = Math.max(1, tx * tesela);
      const x1 = Math.min(ancho - 1, (tx + 1) * tesela);
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const i = y * ancho + x;
          const l = datos[i - ancho] + datos[i + ancho] + datos[i - 1] + datos[i + 1] - 4 * datos[i];
          suma += l;
          sumaCuadrados += l * l;
          cuenta += 1;
        }
      }
      const media = cuenta === 0 ? 0 : suma / cuenta;
      varianzas.push(cuenta === 0 ? 0 : Math.max(0, sumaCuadrados / cuenta - media * media));
    }
  }
  return varianzas;
}

export interface MedidaNitidez {
  // Percentil alto de las varianzas por tesela: «¿hay alguna zona con detalle y enfocada?».
  nitidez: number;
  maxVarianza: number;
  teselas: number;
}

export function medirNitidez(trabajo: ImagenGris, umbrales: Umbrales = UMBRALES_CALIDAD): MedidaNitidez {
  const varianzas = varianzasLaplacianoPorTesela(trabajo, umbrales.tesela);
  return {
    nitidez: percentil(varianzas, umbrales.percentilNitidez),
    maxVarianza: varianzas.reduce((m, v) => (v > m ? v : m), 0),
    teselas: varianzas.length,
  };
}

export function medirExposicion(trabajo: ImagenGris, umbrales: Umbrales = UMBRALES_CALIDAD): { oscuros: number; claros: number } {
  let oscuros = 0;
  let claros = 0;
  for (let i = 0; i < trabajo.datos.length; i += 1) {
    const y = trabajo.datos[i];
    if (y < umbrales.luminanciaOscura) oscuros += 1;
    else if (y > umbrales.luminanciaClara) claros += 1;
  }
  const n = trabajo.datos.length || 1;
  return { oscuros: oscuros / n, claros: claros / n };
}

export interface MetricasCalidad {
  ancho: number;
  alto: number;
  ladoLargo: number;
  ladoCorto: number;
  // ancho / alto de los píxeles tal cual llegan.
  ratio: number;
  // Las siguientes son null cuando hubo una falla dura y no se midieron.
  nitidez: number | null;
  maxVarianza: number | null;
  teselas: number | null;
  oscuros: number | null;
  claros: number | null;
}

export interface ResultadoCalidad {
  aceptable: boolean;
  // En un orden estable: resolución, orientación, oscura, quemada, borrosa/sin detalle. Si hay falla dura, solo ella.
  problemas: Problema[];
  fallaDura: Problema | null;
  metricas: MetricasCalidad;
}

export function evaluarCalidad(imagen: ImagenPixeles, orientacionEsperada: Orientacion, umbrales: Umbrales = UMBRALES_CALIDAD): ResultadoCalidad {
  const { ancho, alto } = imagen;
  const ladoLargo = Math.max(ancho, alto);
  const base = { ancho, alto, ladoLargo, ladoCorto: Math.min(ancho, alto), ratio: ancho / alto };

  if (ladoLargo < umbrales.ladoLargoMinimo) {
    const falla = FALLAS_DURAS.FOTO_MUY_PEQUENA;
    return {
      aceptable: false,
      problemas: [falla],
      fallaDura: falla,
      metricas: { ...base, nitidez: null, maxVarianza: null, teselas: null, oscuros: null, claros: null },
    };
  }

  const trabajo = reducirA(aGris(imagen.datos, ancho, alto), umbrales.tamanoTrabajo);
  const nitidez = medirNitidez(trabajo, umbrales);
  const exposicion = medirExposicion(trabajo, umbrales);

  const problemas: Problema[] = [];
  if (ladoLargo < umbrales.ladoLargoAdvertencia) problemas.push(ADVERTENCIAS.RESOLUCION_BAJA);

  const proporcion = orientacionEsperada === 'apaisada' ? ancho / alto : orientacionEsperada === 'vertical' ? alto / ancho : Infinity;
  const texto = textoOrientacion(orientacionEsperada);
  if (texto !== null && proporcion < umbrales.ratioOrientacion) problemas.push({ ...ADVERTENCIAS.ORIENTACION, texto });

  if (exposicion.oscuros > umbrales.maxOscuros) problemas.push(ADVERTENCIAS.OSCURA);
  if (exposicion.claros > umbrales.maxClaros) problemas.push(ADVERTENCIAS.QUEMADA);

  // Sin nada que enfocar (superficie lisa o tapada) NO es lo mismo que borroso: se avisa distinto y nunca las dos a la vez.
  if (nitidez.maxVarianza < umbrales.sinDetalleMax) problemas.push(ADVERTENCIAS.SIN_DETALLE);
  else if (nitidez.nitidez < umbrales.nitidezMin) problemas.push(ADVERTENCIAS.BORROSA);

  return {
    aceptable: problemas.length === 0,
    problemas,
    fallaDura: null,
    metricas: { ...base, ...nitidez, ...exposicion },
  };
}
