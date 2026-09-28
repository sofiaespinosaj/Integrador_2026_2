import { TipoLavado } from '../domain/tipo-lavado.js';
import { Vehiculo } from '../domain/vehiculo.js';

export abstract class ServiciosGateway {
  abstract getTiposLavado(accessToken: string): Promise<TipoLavado[]>;
  abstract getVehiculos(accessToken: string, clienteId: string): Promise<Vehiculo[]>;
}
