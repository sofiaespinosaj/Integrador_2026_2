import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChatRepositorio } from '../domain/chat.repositorio.js';
import { ConsultaAvisoChat } from '../domain/consulta-aviso-chat.js';
import { determinarModoChat } from '../domain/reglas-chat.js';
import { avisoChatPendiente } from './aviso-chat.js';

@Injectable()
export class MarcarLeidoUseCase {
  constructor(
    private readonly repositorio: ChatRepositorio,
    private readonly aviso: ConsultaAvisoChat,
  ) {}

  async execute(servicioId: string, lectorUserId: string): Promise<{ actualizados: number }> {
    const servicio = await this.repositorio.obtenerServicioParaChat(servicioId);
    if (!servicio) {
      throw new NotFoundException('Servicio no encontrado');
    }

    const esCliente = servicio.clienteUserId === lectorUserId;
    const esConductor = servicio.conductorUserId === lectorUserId;
    if (!esCliente && !esConductor) {
      throw new ForbiddenException('No autorizado para actualizar lectura en este servicio');
    }

    // HU45: igual que al leer el historial; sin aceptación no se marca nada (el conductor no vería «leído» sin motivo).
    if (esCliente && determinarModoChat(servicio.estado) === 'activo' && !(await this.aviso.clienteAceptoVigente(lectorUserId))) {
      throw avisoChatPendiente('ver el chat');
    }

    const actualizados = await this.repositorio.marcarLeidos(servicioId, lectorUserId);
    return { actualizados };
  }
}
