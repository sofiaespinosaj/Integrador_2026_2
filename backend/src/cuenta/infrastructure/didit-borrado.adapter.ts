import { Injectable } from '@nestjs/common';
import { DiditApiClient } from '../../didit/infrastructure/didit-api.client.js';
import { DiditBorradoGateway } from '../application/didit-borrado.gateway.js';

// Reutiliza el cliente de la retención de 30 días (HU32): 404 cuenta como borrada; otro error se lanza con un código corto.
@Injectable()
export class DiditBorradoAdapter extends DiditBorradoGateway {
  constructor(private readonly didit: DiditApiClient) {
    super();
  }

  borrarSesion(sesionId: string): Promise<void> {
    return this.didit.deleteSession(sesionId);
  }
}
