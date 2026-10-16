import { Injectable } from '@nestjs/common';
import { cargarServicioAutorizado, type Actor } from './acceso.js';
import { InspeccionesRepositorio } from './inspecciones.repositorio.js';
import { construirVista, type VistaInspeccion } from './vista-inspeccion.js';

// HU13 — Lee la plantilla de ángulos con el avance de cada uno. Solo lectura: no crea nada y funciona en cualquier estado del
// servicio. Lo pueden usar el conductor asignado y el administrador.
@Injectable()
export class ObtenerInspeccionUseCase {
  constructor(private readonly repositorio: InspeccionesRepositorio) {}

  async execute(actor: Actor, servicioId: string): Promise<VistaInspeccion> {
    await cargarServicioAutorizado(this.repositorio, actor, servicioId, false);
    const inspeccion = await this.repositorio.obtenerInspeccion(servicioId);
    const tomas = inspeccion ? await this.repositorio.listarTomas(inspeccion.id) : [];
    return construirVista(servicioId, inspeccion, tomas);
  }
}
