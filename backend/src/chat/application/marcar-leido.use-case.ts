import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChatRepositorio } from '../domain/chat.repositorio.js';

@Injectable()
export class MarcarLeidoUseCase {
  constructor(private readonly repositorio: ChatRepositorio) {}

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

    const actualizados = await this.repositorio.marcarLeidos(servicioId, lectorUserId);
    return { actualizados };
  }
}
