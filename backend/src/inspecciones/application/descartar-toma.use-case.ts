import { Injectable } from '@nestjs/common';
import { decidirDescartar } from '../domain/reglas-captura.js';
import { cargarServicioAutorizado, cargarTomaDelServicio, exigir, type Actor } from './acceso.js';
import { InspeccionesRepositorio } from './inspecciones.repositorio.js';
import { vistaToma, type VistaToma } from './vista-inspeccion.js';

// HU13 · T25 — Descarta una toma NO confirmada (RF-24). No borra nada: la fila pasa a `descartada` y se conserva. Una toma ya
// confirmada no se descarta (FOTO_YA_CONFIRMADA): para cambiarla se toma otra, que la reemplaza dejando el historial.
@Injectable()
export class DescartarTomaUseCase {
  constructor(private readonly repositorio: InspeccionesRepositorio) {}

  async execute(actor: Actor, servicioId: string, fotoId: string): Promise<{ foto: VistaToma }> {
    const servicio = await cargarServicioAutorizado(this.repositorio, actor, servicioId, true);
    const { inspeccion, toma } = await cargarTomaDelServicio(this.repositorio, servicioId, fotoId);
    exigir(decidirDescartar(toma, servicio.estado, inspeccion.estado));
    return { foto: vistaToma(await this.repositorio.descartarToma(toma.id)) };
  }
}
