import * as jpeg from 'jpeg-js';
import { Injectable } from '@nestjs/common';
import { ValidadorCalidadImagen, type ResultadoValidacion } from '../application/validador-calidad-imagen.js';
import { evaluarCalidad } from '../domain/metricas-imagen.js';
import type { Orientacion } from '../domain/plantilla-angulos.js';
import { FALLAS_DURAS, type Problema } from '../domain/problemas.js';
import { LIMITES_ARCHIVO } from '../domain/umbrales-calidad.js';
import { analizarJpeg } from './analizador-jpeg.js';

// HU13 · T18 — Validador de calidad con `jpeg-js` (0.4.4, versión exacta). Es la ÚNICA clase que conoce el decodificador.
//  1. analiza el archivo (firma, tamaño, dimensiones, orientación EXIF) y lo LIMPIA (sin EXIF/IPTC/comentarios ni datos tras el EOI);
//  2. decodifica el JPEG YA LIMPIO con límites de resolución y de memoria: lo que se mide es exactamente lo que se guarda;
//  3. mide la calidad con métricas clásicas (nitidez, exposición, resolución, orientación). No hay IA.
// Decodificar con jpeg-js es SÍNCRONO y bloquea el hilo principal: T19 mide el costo y T20 decide dónde corre (hilo o worker).

export interface PixelesDecodificados {
  width: number;
  height: number;
  data: ArrayLike<number>;
}
export type OpcionesDecodificacion = {
  useTArray: true;
  formatAsRGBA: true;
  maxResolutionInMP: number;
  maxMemoryUsageInMB: number;
};
export type Decodificador = (datos: Buffer, opciones: OpcionesDecodificacion) => PixelesDecodificados;

const decodificadorJpegJs: Decodificador = (datos, opciones) => jpeg.decode(datos, opciones);

const noGuardable = (falla: Problema, metricas: ResultadoValidacion['metricas'] = null): ResultadoValidacion => ({
  guardable: false,
  limpio: null,
  aceptable: false,
  problemas: [falla],
  fallaDura: falla,
  metricas,
});

@Injectable()
export class ValidadorCalidadJpegJs extends ValidadorCalidadImagen {
  // El decodificador se inyecta solo para probar los límites y los errores sin necesitar un JPEG imposible de fabricar.
  constructor(private readonly decodificar: Decodificador = decodificadorJpegJs) {
    super();
  }

  async validar(entrada: Buffer, orientacion: Orientacion): Promise<ResultadoValidacion> {
    const analisis = analizarJpeg(entrada);
    if (!analisis.ok) return noGuardable(FALLAS_DURAS[analisis.codigo]);

    let pixeles: PixelesDecodificados;
    try {
      pixeles = this.decodificar(analisis.limpio, {
        useTArray: true,
        formatAsRGBA: true,
        maxResolutionInMP: LIMITES_ARCHIVO.maxMegapixeles,
        maxMemoryUsageInMB: LIMITES_ARCHIVO.maxMemoriaMB,
      });
    } catch (error) {
      // jpeg-js avisa «...limit exceeded...» cuando se pasa de resolución o de memoria; cualquier otro error es un archivo ilegible.
      const mensaje = error instanceof Error ? error.message : '';
      return noGuardable(mensaje.includes('limit exceeded') ? FALLAS_DURAS.FOTO_FUERA_DE_LIMITES : FALLAS_DURAS.FOTO_ILEGIBLE);
    }

    // Defensa: lo decodificado debe coincidir con la cabecera que leyó el analizador.
    if (pixeles.width !== analisis.ancho || pixeles.height !== analisis.alto || pixeles.data.length !== analisis.ancho * analisis.alto * 4) {
      return noGuardable(FALLAS_DURAS.FOTO_ILEGIBLE);
    }

    const calidad = evaluarCalidad({ ancho: pixeles.width, alto: pixeles.height, datos: pixeles.data }, orientacion);
    if (calidad.fallaDura) return noGuardable(calidad.fallaDura, calidad.metricas);
    return {
      guardable: true,
      limpio: analisis.limpio,
      aceptable: calidad.aceptable,
      problemas: calidad.problemas,
      fallaDura: null,
      metricas: calidad.metricas,
    };
  }
}
