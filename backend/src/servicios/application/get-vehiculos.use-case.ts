import { Injectable } from '@nestjs/common';
import { ServiciosGateway } from './servicios.gateway.js';
import { Vehiculo } from '../domain/vehiculo.js';

@Injectable()
export class GetVehiculosUseCase {
  constructor(private readonly gateway: ServiciosGateway) {}

  async execute(accessToken: string, clienteId: string): Promise<Vehiculo[]> {
    return this.gateway.getVehiculos(accessToken, clienteId);
  }
}
