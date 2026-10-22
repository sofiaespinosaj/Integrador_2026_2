import { Injectable } from '@nestjs/common';
import type { EstadoLavadero, Lavadero } from '../domain/lavadero.entity.js';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';

@Injectable()
export class ActualizarEstadoLavaderoUseCase {
  constructor(private readonly lavaderosRepositorio: LavaderosRepositorio) {}

  async execute(
    token: string,
    id: string,
    estado: EstadoLavadero,
    visibleEnCatalogo: boolean,
  ): Promise<Lavadero> {
    return this.lavaderosRepositorio.actualizarEstado(token, id, estado, visibleEnCatalogo);
  }
}
