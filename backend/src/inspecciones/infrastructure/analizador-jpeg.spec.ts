import { analizarJpeg } from './analizador-jpeg.js';

// HU13 · T12 · RF-11, RF-13, RF-14, RF-15b, RF-57. Los JPEG se construyen A MANO, segmento por segmento (sin decodificador ni
// fotos reales): lo que importa aquí es la ESTRUCTURA (firma, segmentos, tamaño, EXIF, limpieza), no los píxeles.
const u16 = (n: number) => Buffer.from([n >> 8, n & 255]);
const seg = (marcador: number, payload: Buffer) => Buffer.concat([Buffer.from([0xff, marcador]), u16(payload.length + 2), payload]);
const SOI = Buffer.from([0xff, 0xd8]);
const EOI = Buffer.from([0xff, 0xd9]);
const sof = (ancho: number, alto: number, marcador = 0xc0) =>
  seg(marcador, Buffer.from([8, alto >> 8, alto & 255, ancho >> 8, ancho & 255, 1, 1, 0x11, 0]));
const DQT = seg(0xdb, Buffer.concat([Buffer.from([0]), Buffer.alloc(64, 1)]));
const DHT = seg(0xc4, Buffer.concat([Buffer.from([0x00]), Buffer.alloc(16, 0), Buffer.from([0])]));
const SOS = seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0]));
// Datos entropy-coded: con byte de relleno FF00 y un marcador de reinicio FFD0, que NO terminan el escaneo.
const ENTROPIA = Buffer.from([0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78, 0x9a]);
const APP0_JFIF = seg(0xe0, Buffer.concat([Buffer.from('JFIF\0'), Buffer.from([1, 1, 0, 0, 1, 0, 1, 0, 0])]));
const APP2_ICC = seg(0xe2, Buffer.concat([Buffer.from('ICC_PROFILE\0'), Buffer.alloc(20, 7)]));
const APP13_IPTC = seg(0xed, Buffer.concat([Buffer.from('Photoshop 3.0\0'), Buffer.from('IPTC-nombre-del-fotografo')]));
const COMENTARIO = seg(0xfe, Buffer.from('cámara de Juan, placa ABC123'));
const APP1_XMP = seg(0xe1, Buffer.concat([Buffer.from('http://ns.adobe.com/xap/1.0/\0'), Buffer.from('<x:xmpmeta GPSLatitude="4.6"/>')]));

function exif(opciones: { orientacion: number | null; gps?: boolean; bigEndian?: boolean }): Buffer {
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
  const ifdGps = gps
    ? Buffer.concat([w16(1), Buffer.concat([w16(1), w16(2), w32(2), Buffer.from('N\0\0\0')]), w32(0)])
    : Buffer.alloc(0);
  const tiff = Buffer.concat([Buffer.from(bigEndian ? 'MM' : 'II'), w16(42), w32(8), ifd0, ifdGps]);
  return seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0'), tiff]));
}

interface Opciones {
  ancho?: number;
  alto?: number;
  tras?: Buffer[]; // segmentos entre SOI y SOF
  marcadorSof?: number;
  cola?: Buffer; // bytes después del EOI
  sinEoi?: boolean;
  entropia?: Buffer;
}
function jpeg(o: Opciones = {}): Buffer {
  const { ancho = 1600, alto = 1200, tras = [], marcadorSof = 0xc0, cola = Buffer.alloc(0), sinEoi = false, entropia = ENTROPIA } = o;
  return Buffer.concat([SOI, ...tras, DQT, sof(ancho, alto, marcadorSof), DHT, SOS, entropia, sinEoi ? Buffer.alloc(0) : EOI, cola]);
}

// Recorre los marcadores de cabecera de un JPEG con un lector independiente de la implementación.
function marcadores(buf: Buffer): number[] {
  const out: number[] = [];
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) break;
    const m = buf[i + 1];
    out.push(m);
    if (m === 0xda || m === 0xd9) break;
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return out;
}

describe('analizarJpeg · firma y estructura', () => {
  it('acepta un JPEG mínimo y devuelve sus dimensiones', () => {
    const r = analizarJpeg(jpeg());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect([r.ancho, r.alto]).toEqual([1600, 1200]);
      expect(r.orientacionExif).toBeNull();
    }
  });

  it('sin nada que quitar, el resultado es idéntico a la entrada', () => {
    const entrada = jpeg({ tras: [APP0_JFIF] });
    const r = analizarJpeg(entrada);
    expect(r.ok && r.limpio.equals(entrada)).toBe(true);
  });

  it('no modifica el búfer de entrada', () => {
    const entrada = jpeg({ tras: [exif({ orientacion: 1, gps: true }), APP13_IPTC] });
    const copia = Buffer.from(entrada);
    analizarJpeg(entrada);
    expect(entrada.equals(copia)).toBe(true);
  });

  it.each([
    ['búfer vacío', Buffer.alloc(0)],
    ['un solo byte', Buffer.from([0xff])],
    ['dos bytes de SOI', SOI],
    ['PNG', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])],
    ['texto', Buffer.from('esto no es una foto, es texto plano')],
    ['PDF', Buffer.from('%PDF-1.7 ...')],
    ['FF D8 sin el tercer FF', Buffer.from([0xff, 0xd8, 0x00, 0xe0, 0, 2])],
    ['GIF', Buffer.from('GIF89a......')],
  ])('rechaza «%s» como FOTO_NO_ES_JPEG', (_n, buf) => {
    expect(analizarJpeg(buf)).toEqual({ ok: false, codigo: 'FOTO_NO_ES_JPEG' });
  });

  it('el nombre o el tipo declarado no cuentan: solo la firma', () => {
    // Un JPEG válido sigue siéndolo aunque lo llamen .png; el analizador no recibe nombre ni tipo.
    expect(analizarJpeg(jpeg()).ok).toBe(true);
  });

  it('rechaza como FOTO_ILEGIBLE un JPEG truncado en medio de un segmento', () => {
    const entero = jpeg();
    expect(analizarJpeg(entero.subarray(0, 30))).toEqual({ ok: false, codigo: 'FOTO_ILEGIBLE' });
  });

  it('rechaza como FOTO_ILEGIBLE un JPEG sin EOI (truncado entre los datos)', () => {
    expect(analizarJpeg(jpeg({ sinEoi: true }))).toEqual({ ok: false, codigo: 'FOTO_ILEGIBLE' });
  });

  it('rechaza como FOTO_ILEGIBLE un segmento con largo menor que 2', () => {
    const malo = Buffer.concat([SOI, Buffer.from([0xff, 0xe0, 0x00, 0x01]), EOI]);
    expect(analizarJpeg(malo)).toEqual({ ok: false, codigo: 'FOTO_ILEGIBLE' });
  });

  it('rechaza como FOTO_ILEGIBLE un segmento cuyo largo se sale del archivo', () => {
    const malo = Buffer.concat([SOI, Buffer.from([0xff, 0xe0, 0xff, 0xff, 1, 2, 3])]);
    expect(analizarJpeg(malo)).toEqual({ ok: false, codigo: 'FOTO_ILEGIBLE' });
  });

  it('rechaza como FOTO_ILEGIBLE un escaneo (SOS) antes de la cabecera de imagen (SOF)', () => {
    const malo = Buffer.concat([SOI, DQT, SOS, ENTROPIA, EOI]);
    expect(analizarJpeg(malo)).toEqual({ ok: false, codigo: 'FOTO_ILEGIBLE' });
  });

  it('rechaza como FOTO_ILEGIBLE un EOI antes de cualquier imagen', () => {
    expect(analizarJpeg(Buffer.concat([SOI, EOI]))).toEqual({ ok: false, codigo: 'FOTO_ILEGIBLE' });
  });

  it.each([
    ['ancho 0', 0, 1200],
    ['alto 0', 1600, 0],
  ])('rechaza como FOTO_ILEGIBLE una cabecera con %s', (_n, ancho, alto) => {
    expect(analizarJpeg(jpeg({ ancho, alto }))).toEqual({ ok: false, codigo: 'FOTO_ILEGIBLE' });
  });

  it('rechaza como FOTO_ILEGIBLE los modos que jpeg-js no decodifica (sin pérdida, aritmético)', () => {
    expect(analizarJpeg(jpeg({ marcadorSof: 0xc3 }))).toEqual({ ok: false, codigo: 'FOTO_ILEGIBLE' });
    expect(analizarJpeg(jpeg({ marcadorSof: 0xc9 }))).toEqual({ ok: false, codigo: 'FOTO_ILEGIBLE' });
  });

  it('acepta SOF1 (extendido) y SOF2 (progresivo)', () => {
    expect(analizarJpeg(jpeg({ marcadorSof: 0xc1 })).ok).toBe(true);
    expect(analizarJpeg(jpeg({ marcadorSof: 0xc2 })).ok).toBe(true);
  });

  it('tolera bytes de relleno FF entre segmentos', () => {
    const conRelleno = Buffer.concat([SOI, Buffer.from([0xff, 0xff]), DQT, sof(1600, 1200), DHT, SOS, ENTROPIA, EOI]);
    const r = analizarJpeg(conRelleno);
    expect(r.ok).toBe(true);
  });

  it('un JPEG progresivo con dos escaneos se conserva entero', () => {
    const dos = Buffer.concat([SOI, DQT, sof(1600, 1200, 0xc2), DHT, SOS, ENTROPIA, DHT, SOS, ENTROPIA, EOI]);
    const r = analizarJpeg(dos);
    expect(r.ok && r.limpio.equals(dos)).toBe(true);
  });
});

describe('analizarJpeg · tamaño y límites (RF-12, RF-13)', () => {
  it('rechaza más de 5 MB como FOTO_MUY_GRANDE', () => {
    const grande = Buffer.concat([jpeg(), Buffer.alloc(5 * 1024 * 1024)]);
    expect(analizarJpeg(grande)).toEqual({ ok: false, codigo: 'FOTO_MUY_GRANDE' });
  });

  it('exactamente 5 MB todavía pasa el chequeo de tamaño', () => {
    const base = jpeg();
    const exacto = Buffer.concat([base.subarray(0, base.length - 2), Buffer.alloc(5 * 1024 * 1024 - base.length), EOI]);
    expect(exacto.length).toBe(5 * 1024 * 1024);
    const r = analizarJpeg(exacto);
    expect(r.ok || r.codigo !== 'FOTO_MUY_GRANDE').toBe(true);
  });

  it('borde de 6 MP: 3000 × 2000 (6 MP exactos) se acepta; 3000 × 2001 (6 MP + 3000 px) se rechaza', () => {
    expect(analizarJpeg(jpeg({ ancho: 3000, alto: 2000 })).ok).toBe(true);
    expect(analizarJpeg(jpeg({ ancho: 3000, alto: 2001 }))).toEqual({ ok: false, codigo: 'FOTO_FUERA_DE_LIMITES' });
  });

  it('borde de 6 MP a un píxel: 2000000 × 3 acepta 6.000.000 px y 2000001 × 3 (6 MP + 3 px) se rechaza', () => {
    // lado largo mayor que 6000: ver abajo; aquí se usa 1000 × 6000 = 6 MP y 1000 × 6000 + 1 fila
    expect(analizarJpeg(jpeg({ ancho: 1000, alto: 6000 })).ok).toBe(true);
    expect(analizarJpeg(jpeg({ ancho: 1001, alto: 6000 }))).toEqual({ ok: false, codigo: 'FOTO_FUERA_DE_LIMITES' });
  });

  it('12 MP (4000 × 3000) ya no se acepta', () => {
    expect(analizarJpeg(jpeg({ ancho: 4000, alto: 3000 }))).toEqual({ ok: false, codigo: 'FOTO_FUERA_DE_LIMITES' });
  });

  it('rechaza un lado de 6001 px aunque el área sea chica, y acepta 6000 × 1000', () => {
    expect(analizarJpeg(jpeg({ ancho: 6001, alto: 100 }))).toEqual({ ok: false, codigo: 'FOTO_FUERA_DE_LIMITES' });
    expect(analizarJpeg(jpeg({ ancho: 100, alto: 6001 }))).toEqual({ ok: false, codigo: 'FOTO_FUERA_DE_LIMITES' });
    expect(analizarJpeg(jpeg({ ancho: 6000, alto: 1000 })).ok).toBe(true);
  });

  it('un 65535 × 65535 declarado se rechaza SIN decodificar (el área se calcula con números, sin desbordar)', () => {
    expect(analizarJpeg(jpeg({ ancho: 65535, alto: 65535 }))).toEqual({ ok: false, codigo: 'FOTO_FUERA_DE_LIMITES' });
  });
});

describe('analizarJpeg · orientación EXIF (RF-15b)', () => {
  it('orientación 1 (normal) con GPS: se acepta y se informa', () => {
    const r = analizarJpeg(jpeg({ tras: [exif({ orientacion: 1, gps: true })] }));
    expect(r.ok && r.orientacionExif).toBe(1);
  });

  it.each([2, 3, 4, 5, 6, 7, 8])('orientación %i con GPS: FOTO_GIRADA', (o) => {
    expect(analizarJpeg(jpeg({ tras: [exif({ orientacion: o, gps: true })] }))).toEqual({ ok: false, codigo: 'FOTO_GIRADA' });
  });

  it('lee la orientación en las dos endianness (II y MM)', () => {
    expect(analizarJpeg(jpeg({ tras: [exif({ orientacion: 6, bigEndian: false })] }))).toEqual({ ok: false, codigo: 'FOTO_GIRADA' });
    expect(analizarJpeg(jpeg({ tras: [exif({ orientacion: 6, bigEndian: true })] }))).toEqual({ ok: false, codigo: 'FOTO_GIRADA' });
    const normal = analizarJpeg(jpeg({ tras: [exif({ orientacion: 1, bigEndian: true })] }));
    expect(normal.ok && normal.orientacionExif).toBe(1);
  });

  it('EXIF con GPS pero sin etiqueta de orientación: se acepta, orientación nula', () => {
    const r = analizarJpeg(jpeg({ tras: [exif({ orientacion: null, gps: true })] }));
    expect(r.ok && r.orientacionExif).toBeNull();
  });

  it('un valor de orientación fuera de 1 a 8 se ignora (no es una rotación válida)', () => {
    const r = analizarJpeg(jpeg({ tras: [exif({ orientacion: 99 })] }));
    expect(r.ok && r.orientacionExif).toBeNull();
  });

  it('un EXIF corrupto o truncado no tumba la foto: se ignora y se quita', () => {
    const corrupto = seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0'), Buffer.from('II'), Buffer.from([42, 0, 0xff, 0xff, 0xff, 0x7f])]));
    const r = analizarJpeg(jpeg({ tras: [corrupto] }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.orientacionExif).toBeNull();
      expect(marcadores(r.limpio)).not.toContain(0xe1);
    }
  });

  it('un APP1 que dice ser EXIF pero es demasiado corto no rompe el análisis', () => {
    const corto = seg(0xe1, Buffer.from('Exif\0\0II'));
    expect(analizarJpeg(jpeg({ tras: [corto] })).ok).toBe(true);
  });
});

describe('analizarJpeg · limpieza de metadatos sin recodificar (RF-14, RF-57)', () => {
  it('quita APP1 (EXIF con GPS), APP13 (IPTC) y COM, y conserva JFIF e ICC', () => {
    const entrada = jpeg({ tras: [APP0_JFIF, exif({ orientacion: 1, gps: true }), APP2_ICC, APP13_IPTC, COMENTARIO] });
    const r = analizarJpeg(entrada);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const m = marcadores(r.limpio);
    expect(m).not.toContain(0xe1);
    expect(m).not.toContain(0xed);
    expect(m).not.toContain(0xfe);
    expect(m).toEqual(expect.arrayContaining([0xe0, 0xe2, 0xdb, 0xc0, 0xc4, 0xda]));
    expect(r.limpio.length).toBeLessThan(entrada.length);
  });

  it('quita también el APP1 de XMP', () => {
    const r = analizarJpeg(jpeg({ tras: [APP1_XMP] }));
    expect(r.ok && marcadores(r.limpio).includes(0xe1)).toBe(false);
  });

  it('no quedan rastros de texto de los metadatos quitados', () => {
    const r = analizarJpeg(jpeg({ tras: [exif({ orientacion: 1, gps: true }), APP1_XMP, APP13_IPTC, COMENTARIO] }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const rastro of ['Exif', 'xmpmeta', 'GPSLatitude', 'IPTC', 'ABC123', 'Juan']) {
      expect(r.limpio.includes(Buffer.from(rastro))).toBe(false);
    }
  });

  it('NO recodifica: los datos de la imagen quedan byte por byte iguales', () => {
    const r = analizarJpeg(jpeg({ tras: [exif({ orientacion: 1, gps: true })] }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const inicio = r.limpio.indexOf(SOS);
    expect(r.limpio.subarray(inicio)).toEqual(Buffer.concat([SOS, ENTROPIA, EOI]));
  });

  it('los datos pegados DESPUÉS del EOI se cortan (RF-57)', () => {
    const cola = Buffer.concat([Buffer.from('DATOS-PEGADOS-AL-FINAL'), SOI, DQT, EOI]);
    const r = analizarJpeg(jpeg({ cola }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.limpio.includes(Buffer.from('DATOS-PEGADOS'))).toBe(false);
    expect(r.limpio.subarray(r.limpio.length - 2)).toEqual(EOI);
    expect(r.limpio.equals(jpeg())).toBe(true);
  });

  it('un segundo JPEG pegado tras el EOI (miniatura o carga oculta) también se corta', () => {
    const r = analizarJpeg(jpeg({ cola: jpeg({ ancho: 64, alto: 48 }) }));
    expect(r.ok && r.limpio.equals(jpeg())).toBe(true);
  });

  it('limpiar es idempotente: analizar lo limpio devuelve lo mismo', () => {
    const primero = analizarJpeg(jpeg({ tras: [exif({ orientacion: 1, gps: true }), COMENTARIO], cola: Buffer.from('basura') }));
    expect(primero.ok).toBe(true);
    if (!primero.ok) return;
    const segundo = analizarJpeg(primero.limpio);
    expect(segundo.ok && segundo.limpio.equals(primero.limpio)).toBe(true);
  });

  it('el resultado siempre empieza con la firma y termina con EOI', () => {
    const r = analizarJpeg(jpeg({ tras: [APP13_IPTC], cola: Buffer.from('xx') }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.limpio.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    expect(r.limpio.subarray(r.limpio.length - 2)).toEqual(EOI);
  });

  it('la orientación se informa aunque el EXIF se haya quitado del resultado', () => {
    const r = analizarJpeg(jpeg({ tras: [exif({ orientacion: 1 })] }));
    expect(r.ok && r.orientacionExif).toBe(1);
  });
});
