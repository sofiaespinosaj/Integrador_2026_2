import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Reloj } from '../domain/reloj.js';
import { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import { aTrazabilidadCliente, type TrazabilidadCliente } from '../domain/trazabilidad.js';
import { MSG_NO_ENCONTRADO, MSG_SIN_PERFIL } from './acciones-servicio.js';
import { TrazabilidadRepositorio } from './trazabilidad.repositorio.js';

// HU09 — Trazabilidad de un servicio del cliente. Uno ajeno y uno inexistente dan el mismo 404 (nunca 403), como el
// detalle. `generadoAt` es la hora del servidor: la app no usa el reloj del teléfono.
@Injectable()
export class ObtenerTrazabilidadClienteUseCase {
  constructor(
    private readonly servicios: ServiciosRepositorio,
    private readonly trazabilidad: TrazabilidadRepositorio,
    private readonly reloj: Reloj,
  ) {}

  async execute(userId: string, servicioId: string): Promise<TrazabilidadCliente> {
    const cliente = await this.servicios.buscarClientePorUsuario(userId);
    if (!cliente) throw new ForbiddenException(MSG_SIN_PERFIL);

    const traza = await this.trazabilidad.leerDelCliente(servicioId, cliente.id);
    if (!traza) throw new NotFoundException(MSG_NO_ENCONTRADO);
    return aTrazabilidadCliente(servicioId, traza, this.reloj.ahora());
  }
}
