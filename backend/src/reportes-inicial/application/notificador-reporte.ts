import type { ContenidoNotificacion } from '../domain/notificaciones.js';

// HU15 · D13 · RH15-81 — Puerto para guardar una notificación del reporte (tabla «notificaciones», migración E, que la app escucha en tiempo real). Guardarla
// NUNCA debe tumbar el envío ni la respuesta: los casos de uso la piden después de que su operación ya quedó hecha y no esperan que tenga éxito.
export interface NotificacionNueva extends ContenidoNotificacion {
  // Destinatario (user id de auth).
  userId: string;
  servicioId: string;
}

export abstract class NotificadorReporte {
  abstract notificar(notificacion: NotificacionNueva): Promise<void>;
}

// Sin notificaciones (pruebas, o si no se configura): no hace nada.
export class NotificadorNulo extends NotificadorReporte {
  async notificar(): Promise<void> {
    // nada
  }
}

// Pide la notificación sin dejar que un fallo se propague.
export async function notificarSinFallar(notificador: NotificadorReporte, notificacion: NotificacionNueva): Promise<void> {
  try {
    await notificador.notificar(notificacion);
  } catch {
    // El adaptador ya registra el código; aquí solo se evita que el envío o la respuesta fallen por esto.
  }
}
