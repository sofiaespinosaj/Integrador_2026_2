import { Injectable } from '@nestjs/common';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';
import type { Lavadero } from '../domain/lavadero.entity.js';

@Injectable()
export class ListarLavaderosUseCase {
  constructor(private readonly repositorio: LavaderosRepositorio) {}

  async execute(token: string): Promise<Lavadero[]> {
    return this.repositorio.listarActivos(token);
  }
}
