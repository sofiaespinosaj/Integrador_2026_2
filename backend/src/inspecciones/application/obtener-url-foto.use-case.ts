import { Injectable } from '@nestjs/common';
import type { TipoInspeccion } from '../domain/tipo-inspeccion.js';
import { LIMITES_INSPECCION } from '../domain/umbrales-calidad.js';
import { cargarServicioAutorizado, cargarTomaDelServicio, type Actor } from './acceso.js';
import { AlmacenFotos } from './almacen-fotos.js';
import { ErrorInspeccion } from './errores-inspeccion.js';
import { InspeccionesRepositorio } from './inspecciones.repositorio.js';

// HU13 · T26 — URL firmada de vida corta (180 s) para ver una foto (RF-35). La pueden pedir el conductor asignado y el
// administrador (solo lectura); el cliente no ve nada en esta HU. La foto debe pertenecer a la inspección del servicio de la URL
// (si no, el mismo 404). Se firma también una toma reemplazada o descartada: el historial se conserva. La respuesta solo trae la
// URL y su vigencia, nunca la ruta del objeto como dato aparte, y la URL no se guarda ni se registra.
@Injectable()
export class ObtenerUrlFotoUseCase {
  constructor(
    private readonly repositorio: InspeccionesRepositorio,
    private readonly almacen: AlmacenFotos,
  ) {}

  async execute(actor: Actor, servicioId: string, fotoId: string, tipo: TipoInspeccion = 'inicial'): Promise<{ url: string; expiraEnSegundos: number }> {
    await cargarServicioAutorizado(this.repositorio, actor, servicioId, false);
    const { toma } = await cargarTomaDelServicio(this.repositorio, servicioId, fotoId, tipo);
    try {
      const url = await this.almacen.firmar(toma.ruta, LIMITES_INSPECCION.vigenciaUrlSegundos);
      return { url, expiraEnSegundos: LIMITES_INSPECCION.vigenciaUrlSegundos };
    } catch (error) {
      // El error crudo de Storage puede traer la ruta: no sale.
      throw error instanceof ErrorInspeccion ? error : new ErrorInspeccion('ALMACENAMIENTO_NO_DISPONIBLE');
    }
  }
}
