import { Injectable, Logger } from '@nestjs/common';
import type { VehiculoRegistrado } from '../domain/tarjeta-propiedad.entity.js';
import { VehiculosRepositorio } from '../domain/vehiculos.gateway.js';

/**
 * Caso de uso: consulta todos los vehículos registrados por el cliente autenticado.
 */
@Injectable()
export class ListarVehiculosUseCase {
  private readonly logger = new Logger(ListarVehiculosUseCase.name);

  constructor(private readonly repositorio: VehiculosRepositorio) {}

  async execute(userId: string): Promise<VehiculoRegistrado[]> {
    this.logger.log(`Consultando vehículos registrados para el usuario ${userId}`);
    return this.repositorio.listarPorUsuario(userId);
  }
}
