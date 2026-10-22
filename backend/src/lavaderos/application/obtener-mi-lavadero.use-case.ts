import { Injectable } from '@nestjs/common';
import type { Lavadero } from '../domain/lavadero.entity.js';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';

@Injectable()
export class ObtenerMiLavaderoUseCase {
  constructor(private readonly lavaderosRepositorio: LavaderosRepositorio) {}

  async execute(token: string, userId: string): Promise<Lavadero | null> {
    return this.lavaderosRepositorio.obtenerPorUsuario(token, userId);
  }
}
