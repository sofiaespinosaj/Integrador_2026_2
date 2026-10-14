import { TipoLavado } from '../domain/tipo-lavado.js';

export abstract class ServiciosGateway {
  abstract getTiposLavado(accessToken: string): Promise<TipoLavado[]>;
}
