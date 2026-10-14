import * as jpeg from 'jpeg-js';
import { ValidadorCalidadImagen } from '../application/validador-calidad-imagen.js';
import { LIMITES_ARCHIVO } from '../domain/umbrales-calidad.js';
import {
  borrosa,
  oscura,
  quemada,
  superficieLisaNitida,
  texturaNitida,
  type ImagenRGBA,
} from '../testing/imagenes-sinteticas.js';
import { conCola, exifApp1, insertarTrasSoi, jpegSoloEstructura } from '../testing/jpeg-manual.js';
import { analizarJpeg } from './analizador-jpeg.js';
import { ValidadorCalidadJpegJs } from './validador-calidad-jpegjs.js';

// HU13 · T18 · RF-11…RF-19, RF-57. El validador de la HU13: analiza el archivo, lo LIMPIA, decodifica el JPEG ya limpio y mide.
// Los JPEG de prueba se generan por código con el codificador de jpeg-js a partir de imágenes sintéticas (RNF-07): nunca fotos
// reales. La compresión cambia un poco las métricas, por eso aquí se comprueban los CASOS de la tabla de calidad, no valores finos
// (los bordes de cada umbral ya los cubre metricas-imagen.spec.ts sobre píxeles).
const codificar = (img: ImagenRGBA, calidad = 85): Buffer => jpeg.encode({ data: img.datos, width: img.ancho, height: img.alto }, calidad).data;
const codigos = (r: { problemas: readonly { codigo: string }[] }) => r.problemas.map((p) => p.codigo);

let nitida: Buffer;
let difusa: Buffer;
let negra: Buffer;
let blanca: Buffer;
let pequena: Buffer;
let muyPequena: Buffer;
let vertical: Buffer;
let lisaNitida: Buffer;

beforeAll(() => {
  const base = texturaNitida(1280, 720, 11);
  nitida = codificar(base);
  difusa = codificar(borrosa(base, 4, 3));
  negra = codificar(oscura(1280, 720, 5));
  blanca = codificar(quemada(1280, 720, 5));
  pequena = codificar(texturaNitida(1000, 750, 3));
  muyPequena = codificar(texturaNitida(700, 525, 3));
  vertical = codificar(texturaNitida(720, 1280, 3));
  lisaNitida = codificar(superficieLisaNitida(1280, 720, [200, 200, 200]));
}, 180_000);

describe('ValidadorCalidadJpegJs · tabla de casos de calidad, con JPEG reales', () => {
  const validador = new ValidadorCalidadJpegJs();

  it('cumple el puerto ValidadorCalidadImagen', () => {
    expect(validador).toBeInstanceOf(ValidadorCalidadImagen);
  });

  it('Nítida y bien expuesta → guardable y aceptable, con los bytes limpios y las métricas', async () => {
    const r = await validador.validar(nitida, 'apaisada');
    expect(r.guardable).toBe(true);
    expect(r.aceptable).toBe(true);
    expect(r.problemas).toEqual([]);
    expect(r.fallaDura).toBeNull();
    expect(r.limpio).toBeInstanceOf(Buffer);
    expect(r.metricas?.ladoLargo).toBe(1280);
    expect(r.metricas?.ladoCorto).toBe(720);
  });

  it('Borrosa → BORROSA (se guarda, con advertencia)', async () => {
    const r = await validador.validar(difusa, 'apaisada');
    expect(r.guardable).toBe(true);
    expect(r.aceptable).toBe(false);
    expect(codigos(r)).toContain('BORROSA');
  });

  it('Oscura → OSCURA', async () => {
    expect(codigos(await validador.validar(negra, 'apaisada'))).toContain('OSCURA');
  });

  it('Quemada → QUEMADA', async () => {
    expect(codigos(await validador.validar(blanca, 'apaisada'))).toContain('QUEMADA');
  });

  it('Pequeña (lado largo 1000) → RESOLUCION_BAJA, sigue siendo guardable', async () => {
    const r = await validador.validar(pequena, 'apaisada');
    expect(r.guardable).toBe(true);
    expect(codigos(r)).toContain('RESOLUCION_BAJA');
  });

  it('Muy pequeña (lado largo 700) → falla dura FOTO_MUY_PEQUENA: no se guarda nada', async () => {
    const r = await validador.validar(muyPequena, 'apaisada');
    expect(r.guardable).toBe(false);
    expect(r.fallaDura?.codigo).toBe('FOTO_MUY_PEQUENA');
    expect(r.limpio).toBeNull();
    expect(r.aceptable).toBe(false);
  });

  it('Orientación incorrecta (vertical con un ángulo apaisado) → ORIENTACION, y con «cualquiera» no', async () => {
    expect(codigos(await validador.validar(vertical, 'apaisada'))).toContain('ORIENTACION');
    expect(codigos(await validador.validar(vertical, 'cualquiera'))).not.toContain('ORIENTACION');
  });

  it('Superficie lisa nítida → no se marca borrosa ni sin detalle', async () => {
    const r = await validador.validar(lisaNitida, 'apaisada');
    expect(codigos(r)).not.toContain('BORROSA');
    expect(codigos(r)).not.toContain('SIN_DETALLE');
  });

  it('Archivo corrupto (truncado) → falla dura FOTO_ILEGIBLE', async () => {
    const r = await validador.validar(nitida.subarray(0, 400), 'apaisada');
    expect(r.guardable).toBe(false);
    expect(r.fallaDura?.codigo).toBe('FOTO_ILEGIBLE');
  });

  it('Estructura de JPEG pero sin datos decodificables → falla dura FOTO_ILEGIBLE (el decodificador falla)', async () => {
    const r = await validador.validar(jpegSoloEstructura(1000, 1000), 'apaisada');
    expect(r.guardable).toBe(false);
    expect(r.fallaDura?.codigo).toBe('FOTO_ILEGIBLE');
  });

  it('No es imagen (PNG, texto) → falla dura FOTO_NO_ES_JPEG', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
    expect((await validador.validar(png, 'apaisada')).fallaDura?.codigo).toBe('FOTO_NO_ES_JPEG');
    expect((await validador.validar(Buffer.from('hola, no soy una foto'), 'apaisada')).fallaDura?.codigo).toBe('FOTO_NO_ES_JPEG');
  });

  it('Demasiado grande (> 5 MB) → falla dura FOTO_MUY_GRANDE', async () => {
    const grande = Buffer.concat([nitida, Buffer.alloc(LIMITES_ARCHIVO.maxBytes)]);
    expect((await validador.validar(grande, 'apaisada')).fallaDura?.codigo).toBe('FOTO_MUY_GRANDE');
  });
});

describe('ValidadorCalidadJpegJs · metadatos y limpieza con JPEG reales (RF-14, RF-15b, RF-57)', () => {
  const validador = new ValidadorCalidadJpegJs();

  it('EXIF con GPS y orientación 6 → falla dura FOTO_GIRADA: no se guarda', async () => {
    const r = await validador.validar(insertarTrasSoi(nitida, exifApp1({ orientacion: 6, gps: true })), 'apaisada');
    expect(r.guardable).toBe(false);
    expect(r.fallaDura?.codigo).toBe('FOTO_GIRADA');
    expect(r.limpio).toBeNull();
  });

  it('EXIF con GPS y orientación 1 → se guarda SIN el EXIF, y el resultado sigue decodificando', async () => {
    const conGps = insertarTrasSoi(nitida, exifApp1({ orientacion: 1, gps: true }));
    const r = await validador.validar(conGps, 'apaisada');
    expect(r.guardable).toBe(true);
    const limpio = r.limpio!;
    expect(limpio.includes(Buffer.from('Exif'))).toBe(false);
    expect(limpio.length).toBeLessThan(conGps.length);
    const decodificada = jpeg.decode(limpio, { useTArray: true });
    expect([decodificada.width, decodificada.height]).toEqual([1280, 720]);
  });

  it('las métricas dependen de los píxeles, no del EXIF: con y sin EXIF dan lo mismo', async () => {
    const sin = await validador.validar(nitida, 'apaisada');
    const con = await validador.validar(insertarTrasSoi(nitida, exifApp1({ orientacion: 1, gps: true })), 'apaisada');
    expect(con.metricas).toEqual(sin.metricas);
  });

  it('datos pegados después del EOI no se guardan, y lo guardado sigue decodificando', async () => {
    const r = await validador.validar(conCola(nitida, Buffer.concat([Buffer.from('BASURA-OCULTA'), nitida])), 'apaisada');
    expect(r.guardable).toBe(true);
    expect(r.limpio!.equals(nitida)).toBe(true); // el codificador no escribe metadatos: lo limpio es el JPEG original
    expect(jpeg.decode(r.limpio!, { useTArray: true }).width).toBe(1280);
  });

  it('lo que se mide es lo que se guarda: volver a analizar lo limpio da los mismos bytes', async () => {
    const r = await validador.validar(insertarTrasSoi(nitida, exifApp1({ orientacion: 1, gps: true })), 'apaisada');
    const otra = analizarJpeg(r.limpio!);
    expect(otra.ok && otra.limpio.equals(r.limpio!)).toBe(true);
  });

  it('no modifica el búfer de entrada', async () => {
    const entrada = insertarTrasSoi(nitida, exifApp1({ orientacion: 1, gps: true }));
    const copia = Buffer.from(entrada);
    await validador.validar(entrada, 'apaisada');
    expect(entrada.equals(copia)).toBe(true);
  });
});

describe('ValidadorCalidadJpegJs · el decodificador (inyectado) y sus límites', () => {
  const real = (jpegData: Buffer) => jpeg.decode(jpegData, { useTArray: true, formatAsRGBA: true });

  it('decodifica con los límites del diseño: 12 MP y 160 MB, en RGBA y como Uint8Array', async () => {
    const llamadas: unknown[][] = [];
    const validador = new ValidadorCalidadJpegJs((datos, opciones) => {
      llamadas.push([datos, opciones]);
      return real(datos as Buffer);
    });
    await validador.validar(nitida, 'apaisada');
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0][1]).toEqual({ useTArray: true, formatAsRGBA: true, maxResolutionInMP: 12, maxMemoryUsageInMB: 160 });
  });

  it('decodifica el JPEG YA LIMPIO, no el original', async () => {
    let recibido: Buffer | undefined;
    const validador = new ValidadorCalidadJpegJs((datos) => {
      recibido = datos as Buffer;
      return real(datos as Buffer);
    });
    const conGps = insertarTrasSoi(nitida, exifApp1({ orientacion: 1, gps: true }));
    await validador.validar(conGps, 'apaisada');
    expect(recibido!.includes(Buffer.from('Exif'))).toBe(false);
  });

  it.each([
    ['maxResolutionInMP limit exceeded by 3MP', 'FOTO_FUERA_DE_LIMITES'],
    ['maxMemoryUsageInMB limit exceeded by at least 2MB', 'FOTO_FUERA_DE_LIMITES'],
    ['Invalid Huffman table', 'FOTO_ILEGIBLE'],
    ['', 'FOTO_ILEGIBLE'],
  ])('si el decodificador lanza «%s» → %s', async (mensaje, codigo) => {
    const validador = new ValidadorCalidadJpegJs(() => {
      throw new Error(mensaje);
    });
    const r = await validador.validar(nitida, 'apaisada');
    expect(r.guardable).toBe(false);
    expect(r.fallaDura?.codigo).toBe(codigo);
  });

  it('si el decodificador lanza algo que no es un Error → FOTO_ILEGIBLE', async () => {
    const validador = new ValidadorCalidadJpegJs(() => {
      throw 'cadena suelta';
    });
    expect((await validador.validar(nitida, 'apaisada')).fallaDura?.codigo).toBe('FOTO_ILEGIBLE');
  });

  it('si las dimensiones decodificadas no coinciden con la cabecera → FOTO_ILEGIBLE', async () => {
    const validador = new ValidadorCalidadJpegJs(() => ({ width: 10, height: 10, data: new Uint8Array(400) }));
    expect((await validador.validar(nitida, 'apaisada')).fallaDura?.codigo).toBe('FOTO_ILEGIBLE');
  });

  it('si el búfer decodificado no tiene ancho × alto × 4 bytes → FOTO_ILEGIBLE', async () => {
    const validador = new ValidadorCalidadJpegJs(() => ({ width: 1280, height: 720, data: new Uint8Array(100) }));
    expect((await validador.validar(nitida, 'apaisada')).fallaDura?.codigo).toBe('FOTO_ILEGIBLE');
  });
});
