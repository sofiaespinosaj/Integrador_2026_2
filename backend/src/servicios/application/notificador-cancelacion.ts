// Puerto (HU29): avisar al conductor de que su servicio se canceló. Hoy no hay push (HU23): la implementación solo registra
// el evento. Solo viajan ids; nunca dirección, nombre, correo ni teléfono.
export interface EventoCancelacion {
  servicioId: string;
  conductorId: string;
}

export abstract class NotificadorCancelacion {
  abstract servicioCancelado(evento: EventoCancelacion): Promise<void>;
}
