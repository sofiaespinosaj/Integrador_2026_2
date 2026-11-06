import { Injectable } from '@nestjs/common';
import { AceptacionesService } from '../../legal/application/aceptaciones.service.js';
import { ConsultaAvisoChat } from '../domain/consulta-aviso-chat.js';

// Adaptador del puerto sobre el mecanismo de aceptaciones de HU32 (tipo `chat`).
@Injectable()
export class AvisoChatAdapter extends ConsultaAvisoChat {
  constructor(private readonly aceptaciones: AceptacionesService) {
    super();
  }

  clienteAceptoVigente(userId: string): Promise<boolean> {
    return this.aceptaciones.aceptoVigente(userId, 'chat');
  }
}
