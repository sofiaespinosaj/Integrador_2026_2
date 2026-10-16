// HU13 · T60 — piezas puras del script de calibración (sin lectura de disco ni de la base), para poder probarlas.
import { relative, resolve, isAbsolute, sep } from 'node:path';

// true si `carpeta` es `raiz` o está dentro de ella. Las fotos reales NO deben vivir en el repositorio.
export function estaDentroDe(carpeta, raiz) {
  const rel = relative(resolve(raiz), resolve(carpeta));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel) && !rel.split(sep).includes('..'));
}

// Lo que el titular espera de la foto, según el prefijo del nombre: «buena_*» o «mala_*» (sin distinguir mayúsculas).
export function esperadoPorNombre(nombre) {
  const n = String(nombre).toLowerCase();
  if (n.startsWith('buena')) return 'buena';
  if (n.startsWith('mala')) return 'mala';
  return null;
}

// Reduce una imagen RGBA promediando bloques (área) hasta que su lado largo sea `ladoLargo`. Simula lo que hace la app antes de
// subir (lado largo 1600). Si ya es igual o menor, la devuelve tal cual.
export function reducirRGBA(datos, ancho, alto, ladoLargo) {
  const mayor = Math.max(ancho, alto);
  if (mayor <= ladoLargo) return { datos, ancho, alto };
  const f = ladoLargo / mayor;
  const nAncho = Math.max(1, Math.round(ancho * f));
  const nAlto = Math.max(1, Math.round(alto * f));
  const salida = new Uint8Array(nAncho * nAlto * 4);
  for (let y = 0; y < nAlto; y++) {
    const y0 = Math.floor((y * alto) / nAlto);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * alto) / nAlto));
    for (let x = 0; x < nAncho; x++) {
      const x0 = Math.floor((x * ancho) / nAncho);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * ancho) / nAncho));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * ancho + xx) * 4;
          r += datos[i]; g += datos[i + 1]; b += datos[i + 2]; n++;
        }
      }
      const o = (y * nAncho + x) * 4;
      salida[o] = r / n; salida[o + 1] = g / n; salida[o + 2] = b / n; salida[o + 3] = 255;
    }
  }
  return { datos: salida, ancho: nAncho, alto: nAlto };
}

// Resume cómo se separan las fotos buenas de las malas por nitidez y propone (media geométrica: la nitidez es una varianza) un umbral solo si hay separación limpia.
export function resumirNitidez(filas) {
  const valores = (esp) => filas.filter((f) => f.esperado === esp && typeof f.nitidez === 'number').map((f) => f.nitidez);
  const buenas = valores('buena');
  const malas = valores('mala');
  const minBuenas = buenas.length ? Math.min(...buenas) : null;
  const maxMalas = malas.length ? Math.max(...malas) : null;
  let sugerido = null;
  if (minBuenas !== null && maxMalas !== null && minBuenas > maxMalas) sugerido = Math.round(Math.sqrt(minBuenas * Math.max(maxMalas, 1)));
  return { buenas: buenas.length, malas: malas.length, minBuenas, maxMalas, separables: sugerido !== null, sugerido };
}
