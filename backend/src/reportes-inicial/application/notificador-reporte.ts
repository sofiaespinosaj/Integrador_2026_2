import type { ContenidoNotificacion, TipoNotificacion } from '../domain/notificaciones.js';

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

// Una notificación guardada, tal como la ve la app.
export interface NotificacionGuardada {
  id: string;
  servicioId: string;
  tipo: TipoNotificacion;
  titulo: string;
  texto: string;
  ruta: string;
  leida: boolean;
  creadaAt: string;
}

// La bandeja del usuario: listar las suyas y marcar una leída (nunca se borran).
export abstract class BandejaNotificaciones {
  abstract listar(userId: string, limite: number): Promise<NotificacionGuardada[]>;
  // false = no existe o no es de ese usuario.
  abstract marcarLeida(userId: string, id: string): Promise<boolean>;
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
