import { Injectable } from '@nestjs/common';
import { ChatRepositorio } from '../domain/chat.repositorio.js';
import { ConsultaAvisoChat } from '../domain/consulta-aviso-chat.js';
import type { EstadoChatServicio, Mensaje } from '../domain/mensaje.js';
import { avisoChatPendiente } from './aviso-chat.js';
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
    private readonly aviso: ConsultaAvisoChat,
  ) {}

  async execute(servicioId: string, userId: string, rolUsuario: string): Promise<RespuestaListaChat> {
    const estado = await this.obtenerEstado.execute(servicioId, userId, rolUsuario);

    // HU45: el cliente no ve el historial ni lo marca como leído hasta aceptar el aviso (solo con el chat activo).
    // Va antes de `marcarLeidos` y de listar: el rechazo no deja efectos.
    if (rolUsuario === 'cliente' && estado.modo === 'activo' && !(await this.aviso.clienteAceptoVigente(userId))) {
      throw avisoChatPendiente('ver el chat');
    }
    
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
