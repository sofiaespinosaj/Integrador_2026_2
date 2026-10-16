// HU13 · T18 — Ayudantes para armar JPEG A MANO en las pruebas (segmentos EXIF con GPS, datos pegados al final, cabeceras sin
// píxeles). Solo para pruebas; no se importa desde código de producción.

const u16 = (n: number) => Buffer.from([n >> 8, n & 255]);

export const segmento = (marcador: number, payload: Buffer): Buffer =>
  Buffer.concat([Buffer.from([0xff, marcador]), u16(payload.length + 2), payload]);

// APP1 «Exif» con la etiqueta de orientación (si `orientacion` no es null) y, opcionalmente, una sub-IFD de GPS.
export function exifApp1(opciones: { orientacion: number | null; gps?: boolean; bigEndian?: boolean }): Buffer {
  const { orientacion, gps = false, bigEndian = false } = opciones;
  const w16 = (n: number) => (bigEndian ? u16(n) : Buffer.from([n & 255, n >> 8]));
  const w32 = (n: number) =>
    bigEndian
      ? Buffer.from([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255])
      : Buffer.from([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24]);
  const entradas: Buffer[] = [];
  const cuantas = (orientacion !== null ? 1 : 0) + (gps ? 1 : 0);
  const tamanoIfd0 = 2 + cuantas * 12 + 4;
  if (orientacion !== null) entradas.push(Buffer.concat([w16(0x0112), w16(3), w32(1), w16(orientacion), Buffer.from([0, 0])]));
  if (gps) entradas.push(Buffer.concat([w16(0x8825), w16(4), w32(1), w32(8 + tamanoIfd0)]));
  const ifd0 = Buffer.concat([w16(cuantas), ...entradas, w32(0)]);
  const ifdGps = gps ? Buffer.concat([w16(1), Buffer.concat([w16(1), w16(2), w32(2), Buffer.from('N\0\0\0')]), w32(0)]) : Buffer.alloc(0);
  const tiff = Buffer.concat([Buffer.from(bigEndian ? 'MM' : 'II'), w16(42), w32(8), ifd0, ifdGps]);
  return segmento(0xe1, Buffer.concat([Buffer.from('Exif\0\0'), tiff]));
}

// Inserta un segmento justo después de SOI (la firma FF D8) de un JPEG real.
export function insertarTrasSoi(jpegReal: Buffer, seg: Buffer): Buffer {
  return Buffer.concat([jpegReal.subarray(0, 2), seg, jpegReal.subarray(2)]);
}

// Pega bytes después del EOI de un JPEG real.
export function conCola(jpegReal: Buffer, cola: Buffer): Buffer {
  return Buffer.concat([jpegReal, cola]);
}

// JPEG con la ESTRUCTURA correcta (pasa el analizador) pero sin datos de imagen decodificables.
export function jpegSoloEstructura(ancho: number, alto: number): Buffer {
  const sof = segmento(0xc0, Buffer.from([8, alto >> 8, alto & 255, ancho >> 8, ancho & 255, 1, 1, 0x11, 0]));
  const dqt = segmento(0xdb, Buffer.concat([Buffer.from([0]), Buffer.alloc(64, 1)]));
  const dht = segmento(0xc4, Buffer.concat([Buffer.from([0x00]), Buffer.alloc(16, 0), Buffer.from([0])]));
  const sos = segmento(0xda, Buffer.from([1, 1, 0, 0, 63, 0]));
  return Buffer.concat([Buffer.from([0xff, 0xd8]), dqt, sof, dht, sos, Buffer.from([0x12, 0x34, 0x56]), Buffer.from([0xff, 0xd9])]);
}
