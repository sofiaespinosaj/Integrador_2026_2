import { LIMITES_ARCHIVO } from '../domain/umbrales-calidad.js';

// HU13 · T12 — Analizador de JPEG SIN dependencias. Hace, sobre el archivo tal como llega, todo lo que no necesita decodificar
// píxeles (RF-11, RF-13, RF-14, RF-15b, RF-57):
//  1. comprueba la FIRMA a mano (FF D8 FF); no se usa `file-type` ni se mira el nombre o el tipo declarado;
//  2. recorre los segmentos y lee el tamaño de la imagen (SOF0/1/2) SIN decodificar, para rechazar lo enorme barato;
//  3. lee la orientación EXIF (etiqueta 0x0112) con comprobación de límites;
//  4. LIMPIA sin recodificar: omite APP1 (EXIF/XMP, incluida la ubicación GPS), APP13 (IPTC) y COM, y CORTA todo lo posterior al
//     marcador de fin de imagen (EOI), de modo que datos pegados al final no se guardan.
// El resultado `limpio` son exactamente los bytes que se almacenarán; el decodificador mide ESE búfer, no el original.

export type CodigoFallaAnalisis =
  | 'FOTO_NO_ES_JPEG'
  | 'FOTO_MUY_GRANDE'
  | 'FOTO_ILEGIBLE'
  | 'FOTO_FUERA_DE_LIMITES'
  | 'FOTO_GIRADA';

export type ResultadoAnalisis =
  | { ok: true; ancho: number; alto: number; orientacionExif: number | null; limpio: Buffer }
  | { ok: false; codigo: CodigoFallaAnalisis };

const falla = (codigo: CodigoFallaAnalisis): ResultadoAnalisis => ({ ok: false, codigo });

const SOI = Buffer.from([0xff, 0xd8]);
const EOI = Buffer.from([0xff, 0xd9]);

const M_SOS = 0xda;
const M_EOI = 0xd9;
const M_APP1 = 0xe1;
const M_APP13 = 0xed;
const M_COM = 0xfe;
// Marcadores que se quitan al limpiar.
const SE_QUITAN = new Set([M_APP1, M_APP13, M_COM]);
// SOF que jpeg-js sabe decodificar: base (0), extendida secuencial (1) y progresiva (2), todas de 8 bits.
const SOF_SOPORTADOS = new Set([0xc0, 0xc1, 0xc2]);
// Otros SOF (sin pérdida, aritméticos, jerárquicos): se rechazan. 0xc4 es DHT, 0xc8 JPG y 0xcc DAC: no son SOF.
const esSofNoSoportado = (m: number) => m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m) && !SOF_SOPORTADOS.has(m);

export function analizarJpeg(entrada: Buffer): ResultadoAnalisis {
  const n = entrada.length;
  if (n > LIMITES_ARCHIVO.maxBytes) return falla('FOTO_MUY_GRANDE');
  if (n < 3 || entrada[0] !== 0xff || entrada[1] !== 0xd8 || entrada[2] !== 0xff) return falla('FOTO_NO_ES_JPEG');

  const piezas: Buffer[] = [SOI];
  let i = 2;
  let ancho = 0;
  let alto = 0;
  let orientacion: number | null = null;
  let vistoSos = false;
  let terminado = false;

  while (i < n) {
    if (entrada[i] !== 0xff) return falla('FOTO_ILEGIBLE');
    while (i < n && entrada[i] === 0xff) i += 1; // bytes de relleno
    if (i >= n) return falla('FOTO_ILEGIBLE');
    const marcador = entrada[i];
    i += 1;

    if (marcador === M_EOI) {
      if (!vistoSos) return falla('FOTO_ILEGIBLE');
      piezas.push(EOI);
      terminado = true;
      break; // todo lo que siga al EOI se descarta (RF-57)
    }
    // Marcadores sin largo (SOI repetido, TEM, RSTn) no pueden estar en la cabecera.
    if (marcador === 0x00 || marcador === 0x01 || marcador === 0xd8 || (marcador >= 0xd0 && marcador <= 0xd7)) {
      return falla('FOTO_ILEGIBLE');
    }

    if (i + 2 > n) return falla('FOTO_ILEGIBLE');
    const largo = entrada.readUInt16BE(i);
    if (largo < 2 || i + largo > n) return falla('FOTO_ILEGIBLE');
    const payload = entrada.subarray(i + 2, i + largo);
    const segmento = entrada.subarray(i - 2, i + largo); // FF + marcador + largo + datos

    if (SOF_SOPORTADOS.has(marcador)) {
      if (ancho !== 0 || payload.length < 6 || payload[0] !== 8) return falla('FOTO_ILEGIBLE');
      alto = payload.readUInt16BE(1);
      ancho = payload.readUInt16BE(3);
      if (ancho === 0 || alto === 0) return falla('FOTO_ILEGIBLE');
    } else if (esSofNoSoportado(marcador)) {
      return falla('FOTO_ILEGIBLE');
    }

    if (marcador === M_APP1) orientacion = leerOrientacionExif(payload) ?? orientacion;
    if (!SE_QUITAN.has(marcador)) piezas.push(segmento);
    i += largo;

    if (marcador === M_SOS) {
      if (ancho === 0) return falla('FOTO_ILEGIBLE'); // escaneo antes de conocer la imagen
      vistoSos = true;
      // Datos del escaneo: hasta el siguiente marcador "de verdad" (FF00 es relleno y FFD0-FFD7 son reinicios).
      let j = i;
      while (j < n) {
        if (entrada[j] !== 0xff) {
          j += 1;
          continue;
        }
        if (j + 1 >= n) return falla('FOTO_ILEGIBLE');
        const siguiente = entrada[j + 1];
        if (siguiente === 0x00 || (siguiente >= 0xd0 && siguiente <= 0xd7)) j += 2;
        else if (siguiente === 0xff) j += 1;
        else break;
      }
      piezas.push(entrada.subarray(i, j));
      i = j;
    }
  }

  if (!terminado || ancho === 0) return falla('FOTO_ILEGIBLE');
  if (ancho > LIMITES_ARCHIVO.maxLado || alto > LIMITES_ARCHIVO.maxLado || ancho * alto > LIMITES_ARCHIVO.maxMegapixeles * 1_000_000) {
    return falla('FOTO_FUERA_DE_LIMITES');
  }
  if (orientacion !== null && orientacion !== 1) return falla('FOTO_GIRADA');

  return { ok: true, ancho, alto, orientacionExif: orientacion, limpio: Buffer.concat(piezas) };
}

// Lee la etiqueta de orientación (0x0112) del IFD0 de un APP1 «Exif». Devuelve 1 a 8, o null si no hay etiqueta o el EXIF está
// corrupto o truncado (nunca lanza: cada lectura se comprueba contra el largo disponible).
function leerOrientacionExif(payload: Buffer): number | null {
  if (payload.length < 14 || payload.toString('latin1', 0, 6) !== 'Exif\0\0') return null;
  const tiff = payload.subarray(6);
  const orden = tiff.toString('latin1', 0, 2);
  if (orden !== 'II' && orden !== 'MM') return null;
  const le = orden === 'II';
  const r16 = (o: number) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const r32 = (o: number) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  if (r16(2) !== 42) return null;
  const ifd = r32(4);
  if (ifd + 2 > tiff.length) return null;
  const cuantas = r16(ifd);
  for (let k = 0; k < cuantas; k += 1) {
    const e = ifd + 2 + k * 12;
    if (e + 12 > tiff.length) return null;
    if (r16(e) !== 0x0112) continue;
    if (r16(e + 2) !== 3 || r32(e + 4) !== 1) return null;
    const valor = r16(e + 8);
    return valor >= 1 && valor <= 8 ? valor : null;
  }
  return null;
}
