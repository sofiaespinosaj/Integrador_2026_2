import { Injectable } from '@nestjs/common';
import { buscarAngulo } from '../domain/plantilla-angulos.js';
import { LIMITES_INSPECCION } from '../domain/umbrales-calidad.js';
import { cargarServicioAutorizado, type Actor } from './acceso.js';
import { AlmacenFotos } from './almacen-fotos.js';
import { ErrorInspeccion } from './errores-inspeccion.js';
import { InspeccionesRepositorio } from './inspecciones.repositorio.js';

// HU18 · D7, RH18-20 a RH18-23, D17 — La foto INICIAL del mismo ángulo como guía al capturar la final: URL firmada de vida corta (180 s).
//  · solo el conductor asignado (conductor ajeno o servicio inexistente → el mismo 404; cliente y admin → 403; el admin lee la inicial por la
//    ruta de la inicial);
//  · atada a la inspección FINAL: si la final no está abierta, el mismo 404;
//  · sin foto inicial confirmada del ángulo —o sin inspección inicial cerrada— NO es un error: `{ disponible: false }` y la app no muestra miniatura;
//  · la respuesta solo trae la URL y su vigencia, nunca la ruta del objeto; la URL no se guarda ni se registra.
export type GuiaFotoInicial = { disponible: false } | { disponible: true; url: string; expiraEnSegundos: number };

@Injectable()
export class ObtenerFotoInicialGuiaUseCase {
  constructor(
    private readonly repositorio: InspeccionesRepositorio,
    private readonly almacen: AlmacenFotos,
  ) {}

  async execute(actor: Actor, servicioId: string, angulo: string): Promise<GuiaFotoInicial> {
    await cargarServicioAutorizado(this.repositorio, actor, servicioId, true);
    const plantilla = typeof angulo === 'string' ? buscarAngulo(angulo) : undefined;
    if (!plantilla) throw new ErrorInspeccion('ANGULO_NO_VALIDO');

    const final = await this.repositorio.obtenerInspeccion(servicioId, 'final');
    if (!final) throw new ErrorInspeccion('NO_ENCONTRADO');

    const inicial = await this.repositorio.obtenerTomaInicialVigente(servicioId, plantilla.id);
    if (!inicial) return { disponible: false };
    try {
      const url = await this.almacen.firmar(inicial.ruta, LIMITES_INSPECCION.vigenciaUrlSegundos);
      return { disponible: true, url, expiraEnSegundos: LIMITES_INSPECCION.vigenciaUrlSegundos };
    } catch (error) {
      // El error crudo de Storage puede traer la ruta: no sale.
      throw error instanceof ErrorInspeccion ? error : new ErrorInspeccion('ALMACENAMIENTO_NO_DISPONIBLE');
    }
  }
}
