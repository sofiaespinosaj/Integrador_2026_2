import { ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import type { ServicioTracking } from '../domain/servicio-tracking.js';
import { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import { MSG_NO_ENCONTRADO, MSG_SIN_PERFIL } from './acciones-servicio.js';

// HU12 — Consulta datos espaciales y de seguimiento en vivo del servicio para el mapa del cliente.
// Mismo 404 para servicios inexistentes o ajenos.
@Injectable()
export class ObtenerTrackingServicioUseCase {
  private readonly consultasPorUsuario = new Map<string, number[]>();
  private readonly LIMITE_CONSULTAS = 60; // máx 60 consultas por minuto
  private readonly VENTANA_MS = 60_000;

  constructor(private readonly repositorio: ServiciosRepositorio) {}

  async execute(userId: string, id: string): Promise<ServicioTracking> {
    const ahora = Date.now();
    const timestamps = (this.consultasPorUsuario.get(userId) || []).filter(
      (t) => ahora - t < this.VENTANA_MS,
    );
    if (timestamps.length >= this.LIMITE_CONSULTAS) {
      throw new HttpException(
        'Demasiadas consultas de seguimiento en vivo. Por favor espera un momento.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    timestamps.push(ahora);
    this.consultasPorUsuario.set(userId, timestamps);

    const cliente = await this.repositorio.buscarClientePorUsuario(userId);
    if (!cliente) throw new ForbiddenException(MSG_SIN_PERFIL);

    const tracking = await this.repositorio.buscarTracking(id, cliente.id);
    if (!tracking) throw new NotFoundException(MSG_NO_ENCONTRADO);

    return tracking;
  }
}
