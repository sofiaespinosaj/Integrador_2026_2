import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { ServicioTracking } from '../domain/servicio-tracking.js';
import { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import { MSG_NO_ENCONTRADO, MSG_SIN_PERFIL } from './acciones-servicio.js';

// HU12 — Consulta datos espaciales y de seguimiento en vivo del servicio para el mapa del cliente.
// Mismo 404 para servicios inexistentes o ajenos.
@Injectable()
export class ObtenerTrackingServicioUseCase {
  constructor(private readonly repositorio: ServiciosRepositorio) {}

  async execute(userId: string, id: string): Promise<ServicioTracking> {
    const cliente = await this.repositorio.buscarClientePorUsuario(userId);
    if (!cliente) throw new ForbiddenException(MSG_SIN_PERFIL);

    const tracking = await this.repositorio.buscarTracking(id, cliente.id);
    if (!tracking) throw new NotFoundException(MSG_NO_ENCONTRADO);

    return tracking;
  }
}
