import { Injectable, NotFoundException } from '@nestjs/common';
import { ChatRepositorio } from '../domain/chat.repositorio.js';
import type { HistorialChatAdmin } from '../domain/mensaje.js';

@Injectable()
export class ObtenerHistorialAdminUseCase {
  constructor(private readonly repositorio: ChatRepositorio) {}

  async execute(servicioId: string): Promise<HistorialChatAdmin> {
    const historial = await this.repositorio.obtenerHistorialAdmin(servicioId);
    if (!historial) {
      throw new NotFoundException('Servicio no encontrado');
    }
    return historial;
  }
}
