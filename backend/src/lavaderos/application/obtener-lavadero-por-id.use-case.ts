import { Injectable, NotFoundException } from '@nestjs/common';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';
import type { Lavadero } from '../domain/lavadero.entity.js';

@Injectable()
export class ObtenerLavaderoPorIdUseCase {
  constructor(private readonly repositorio: LavaderosRepositorio) {}

  async execute(id: string, token: string): Promise<Lavadero> {
    const lavadero = await this.repositorio.obtenerPorId(id, token);
    if (!lavadero || lavadero.estado !== 'activo') {
      throw new NotFoundException('El lavadero solicitado no existe o no se encuentra activo.');
    }
    return lavadero;
  }
}
