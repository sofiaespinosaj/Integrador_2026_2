import { Injectable } from '@nestjs/common';
import { ServiciosGateway } from './servicios.gateway.js';
import { TipoLavado } from '../domain/tipo-lavado.js';

@Injectable()
export class GetCatalogoUseCase {
  constructor(private readonly gateway: ServiciosGateway) {}

  async execute(accessToken: string): Promise<TipoLavado[]> {
    return this.gateway.getTiposLavado(accessToken);
  }
}
