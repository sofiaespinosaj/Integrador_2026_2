import { Injectable, Logger } from '@nestjs/common';
import { NotificadorCancelacion, type EventoCancelacion } from '../application/notificador-cancelacion.js';

// Implementación de la HU29: solo registra el evento (gancho para el push de la HU23). Solo escribe los dos ids, aunque el
// evento traiga más campos. Un fallo del registro no se propaga: avisar al conductor no debe deshacer una cancelación.
@Injectable()
export class NotificadorCancelacionRegistro extends NotificadorCancelacion {
  private readonly logger = new Logger(NotificadorCancelacionRegistro.name);

  async servicioCancelado(evento: EventoCancelacion): Promise<void> {
    try {
      this.logger.log(`Servicio ${evento.servicioId} cancelado con el conductor ${evento.conductorId} asignado`);
    } catch {
      // Sin efecto: ver el comentario de la clase.
    }
  }
}
