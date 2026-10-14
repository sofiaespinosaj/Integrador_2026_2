import { ForbiddenException, Injectable } from '@nestjs/common';
import { Reloj } from '../domain/reloj.js';
import type { FiltroServicios, ServicioDetalle } from '../domain/servicio.js';
import { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import { conAcciones, MSG_SIN_PERFIL } from './acciones-servicio.js';

// HU06 (ampliación) — «Mis servicios»: los servicios del cliente de la sesión, con las acciones permitidas
// calculadas con el reloj del servidor. No exige identidad verificada (solo perfil de cliente).
@Injectable()
export class ListarServiciosUseCase {
  constructor(
    private readonly repositorio: ServiciosRepositorio,
    private readonly reloj: Reloj,
  ) {}

  async execute(userId: string, filtro: FiltroServicios): Promise<ServicioDetalle[]> {
    const cliente = await this.repositorio.buscarClientePorUsuario(userId);
    if (!cliente) throw new ForbiddenException(MSG_SIN_PERFIL);

    const servicios = await this.repositorio.listarDelCliente(cliente.id, filtro);
    const ahora = this.reloj.ahora();
    return servicios.map((s) => conAcciones(s, ahora));
  }
}
