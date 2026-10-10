import { ForbiddenException, Injectable } from '@nestjs/common';
import type { CotizacionCancelacion } from '../domain/cancelacion.js';
import { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import { MSG_SIN_PERFIL } from './acciones-servicio.js';
import { CancelacionRepositorio } from './cancelacion.repositorio.js';

// HU29 — Lo que pasaría si el cliente cancelara AHORA (tiempo restante y costo), calculado por la base con su hora. Solo
// lectura. No exige la identidad verificada (basta el perfil de cliente): una persona siempre debe poder cancelar lo suyo.
// Un servicio ajeno y uno inexistente dan el mismo 404 (lo decide la base).
@Injectable()
export class CotizarCancelacionUseCase {
  constructor(
    private readonly servicios: ServiciosRepositorio,
    private readonly cancelacion: CancelacionRepositorio,
  ) {}

  async execute(userId: string, servicioId: string): Promise<CotizacionCancelacion> {
    const cliente = await this.servicios.buscarClientePorUsuario(userId);
    if (!cliente) throw new ForbiddenException(MSG_SIN_PERFIL);
    return this.cancelacion.cotizar(userId, servicioId);
  }
}
