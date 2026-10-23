import { Injectable } from '@nestjs/common';
import { cargarServicioAutorizado, type Actor } from './acceso.js';
import { cargarVistaFinal } from './cargar-vista-final.js';
import { InspeccionesRepositorio } from './inspecciones.repositorio.js';
import type { VistaInspeccionFinal } from './vista-inspeccion-final.js';

// HU18 · RH18-80 a RH18-82, RH18-89 — Lee la inspección FINAL con su avance. Solo lectura: no crea nada y funciona en cualquier estado
// del servicio. Lo pueden usar el conductor asignado y el administrador (que además recibe las horas, D19). El cliente recibe 403:
// en HU18 no ve nada de la inspección final.
@Injectable()
export class ObtenerInspeccionFinalUseCase {
  constructor(private readonly repositorio: InspeccionesRepositorio) {}

  async execute(actor: Actor, servicioId: string): Promise<VistaInspeccionFinal> {
    await cargarServicioAutorizado(this.repositorio, actor, servicioId, false);
    const inspeccion = await this.repositorio.obtenerInspeccion(servicioId, 'final');
    return cargarVistaFinal(this.repositorio, servicioId, inspeccion, actor.rol === 'admin');
  }
}
