import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Reloj } from '../domain/reloj.js';
import type { ServicioDetalle } from '../domain/servicio.js';
import { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import { conAcciones, MSG_NO_ENCONTRADO, MSG_SIN_PERFIL } from './acciones-servicio.js';

// HU06 (ampliación) — Detalle de un servicio del cliente. Uno ajeno y uno inexistente dan el mismo 404.
// No exige identidad verificada (solo perfil de cliente).
@Injectable()
export class ObtenerServicioUseCase {
  constructor(
    private readonly repositorio: ServiciosRepositorio,
    private readonly reloj: Reloj,
  ) {}

  async execute(userId: string, id: string): Promise<ServicioDetalle> {
    const cliente = await this.repositorio.buscarClientePorUsuario(userId);
    if (!cliente) throw new ForbiddenException(MSG_SIN_PERFIL);

    const servicio = await this.repositorio.buscarDetalle(id, cliente.id);
    if (!servicio) throw new NotFoundException(MSG_NO_ENCONTRADO);
    return conAcciones(servicio, this.reloj.ahora());
  }
}
