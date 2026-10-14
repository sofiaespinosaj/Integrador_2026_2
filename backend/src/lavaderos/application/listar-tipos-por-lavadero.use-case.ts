import { Injectable, NotFoundException } from '@nestjs/common';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';
import type { TipoLavadoEstablecimiento } from '../domain/lavadero.entity.js';

@Injectable()
export class ListarTiposPorLavaderoUseCase {
  constructor(private readonly repositorio: LavaderosRepositorio) {}

  async execute(lavaderoId: string, token: string): Promise<TipoLavadoEstablecimiento[]> {
    const lavadero = await this.repositorio.obtenerPorId(lavaderoId, token);
    if (!lavadero || lavadero.estado !== 'activo') {
      throw new NotFoundException('El lavadero indicado no existe o no se encuentra activo.');
    }

    return this.repositorio.listarTiposPorLavadero(lavaderoId, token);
  }
}
