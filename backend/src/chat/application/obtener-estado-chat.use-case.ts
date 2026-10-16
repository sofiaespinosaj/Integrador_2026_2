import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChatRepositorio } from '../domain/chat.repositorio.js';
import type { EstadoChatServicio, ParticipanteChat } from '../domain/mensaje.js';
import { determinarModoChat, motivoSegunModo } from '../domain/reglas-chat.js';

@Injectable()
export class ObtenerEstadoChatUseCase {
  constructor(private readonly repositorio: ChatRepositorio) {}

  async execute(servicioId: string, userId: string, rolUsuario: string): Promise<EstadoChatServicio> {
    const servicio = await this.repositorio.obtenerServicioParaChat(servicioId);
    if (!servicio) {
      throw new NotFoundException('Servicio no encontrado');
    }

    const esAdmin = rolUsuario === 'admin';
    const esCliente = servicio.clienteUserId === userId;
    const esConductor = servicio.conductorUserId === userId;

    if (!esAdmin && !esCliente && !esConductor) {
      throw new ForbiddenException('No tienes acceso a este chat');
    }

    const modo = determinarModoChat(servicio.estado);
    const motivo = motivoSegunModo(modo, servicio.estado);

    let otroParticipante: ParticipanteChat | null = null;
    if (esCliente && servicio.conductorUserId && servicio.conductorNombre) {
      otroParticipante = {
        id: servicio.conductorUserId,
        nombre: servicio.conductorNombre,
        rol: 'conductor',
      };
    } else if (esConductor && servicio.clienteUserId && servicio.clienteNombre) {
      otroParticipante = {
        id: servicio.clienteUserId,
        nombre: servicio.clienteNombre,
        rol: 'cliente',
      };
    }

    return {
      servicioId,
      modo,
      motivo,
      estadoServicio: servicio.estado,
      otroParticipante,
    };
  }
}
