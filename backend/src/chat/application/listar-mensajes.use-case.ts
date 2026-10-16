import { Injectable } from '@nestjs/common';
import { ChatRepositorio } from '../domain/chat.repositorio.js';
import type { EstadoChatServicio, Mensaje } from '../domain/mensaje.js';
import { ObtenerEstadoChatUseCase } from './obtener-estado-chat.use-case.js';

export interface RespuestaListaChat {
  estado: EstadoChatServicio;
  mensajes: Mensaje[];
}

@Injectable()
export class ListarMensajesUseCase {
  constructor(
    private readonly repositorio: ChatRepositorio,
    private readonly obtenerEstado: ObtenerEstadoChatUseCase,
  ) {}

  async execute(servicioId: string, userId: string, rolUsuario: string): Promise<RespuestaListaChat> {
    const estado = await this.obtenerEstado.execute(servicioId, userId, rolUsuario);
    
    // Si es participante, marcar como leídos los mensajes que no sean suyos
    if (rolUsuario !== 'admin') {
      await this.repositorio.marcarLeidos(servicioId, userId);
    }

    const mensajes = await this.repositorio.listarMensajes(servicioId);

    return {
      estado,
      mensajes,
    };
  }
}
