import { Injectable } from '@nestjs/common';
import { ChatRepositorio } from '../domain/chat.repositorio.js';
import type { NotificacionChat } from '../domain/mensaje.js';

@Injectable()
export class ListarNotificacionesNoLeidasUseCase {
  constructor(private readonly repositorio: ChatRepositorio) {}

  execute(userId: string, rolUsuario: string): Promise<NotificacionChat[]> {
    return this.repositorio.listarMensajesNoLeidos(userId, rolUsuario);
  }
}
