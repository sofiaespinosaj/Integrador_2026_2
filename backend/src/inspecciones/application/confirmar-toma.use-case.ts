import { Injectable } from '@nestjs/common';
import { decidirConfirmar, tieneAdvertencias } from '../domain/reglas-captura.js';
import { CONTEXTO_INSPECCION, type TipoInspeccion } from '../domain/tipo-inspeccion.js';
import { cargarServicioAutorizado, cargarTomaDelServicio, exigir, type Actor } from './acceso.js';
import { InspeccionesRepositorio } from './inspecciones.repositorio.js';
import { vistaToma, type VistaToma } from './vista-inspeccion.js';

// HU13 · T25 — El conductor confirma que una toma «se ve clara» (confirmación humana, RF-21).
//  · una toma con advertencias solo se confirma con la aceptación EXPLÍCITA (RF-22) y queda registrada «con advertencias»;
//  · confirmar lo ya confirmado es idempotente (200, sin tocar la base);
//  · la toma debe ser de la inspección del servicio de la URL (si no, 404 igual que si no existiera);
//  · quién confirma sale del TOKEN y la hora la pone la base.
@Injectable()
export class ConfirmarTomaUseCase {
  constructor(private readonly repositorio: InspeccionesRepositorio) {}

  // HU18: `tipo` (por defecto la inicial) elige la inspección de la toma y el estado del servicio en el que se puede confirmar.
  async execute(actor: Actor, servicioId: string, fotoId: string, aceptoAdvertencias: boolean, tipo: TipoInspeccion = 'inicial'): Promise<{ foto: VistaToma }> {
    const servicio = await cargarServicioAutorizado(this.repositorio, actor, servicioId, true);
    const { inspeccion, toma } = await cargarTomaDelServicio(this.repositorio, servicioId, fotoId, tipo);

    const decision = decidirConfirmar(toma, aceptoAdvertencias, servicio.estado, inspeccion.estado, CONTEXTO_INSPECCION[tipo].estadoServicioCaptura);
    exigir(decision, tipo);
    if ('idempotente' in decision) return { foto: vistaToma(toma) };

    const confirmada = await this.repositorio.confirmarToma(toma.id, actor.userId, tieneAdvertencias(toma));
    return { foto: vistaToma(confirmada) };
  }
}
