import { Injectable, Logger } from '@nestjs/common';
import { VehiculosRepositorio } from '../domain/vehiculos.gateway.js';

@Injectable()
export class EliminarVehiculoUseCase {
  private readonly logger = new Logger(EliminarVehiculoUseCase.name);

  constructor(private readonly repositorio: VehiculosRepositorio) {}

  async execute(vehiculoId: string, userId: string): Promise<{ success: boolean; mensaje: string }> {
    await this.repositorio.eliminar(vehiculoId, userId);
    this.logger.log(`Vehículo ${vehiculoId} eliminado correctamente por usuario ${userId}`);
    return { success: true, mensaje: 'Vehículo eliminado correctamente.' };
  }
}
