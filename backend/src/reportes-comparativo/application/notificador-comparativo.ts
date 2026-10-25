import type { ContenidoNotificacionComparativo } from '../domain/notificaciones.js';

// HU19 · T52 · RH19-44 — Puerto para guardar una notificación del reporte comparativo en la tabla «notificaciones» (la de HU15, que la app escucha en tiempo
// real). Es PROPIO de HU19 y no reutiliza `NotificadorReporte` de HU15 porque ese puerto tipa `tipo` con sus tres valores y el módulo `reportes-inicial` no se
// modifica (aviso 5): la tabla, la bandeja y la campana sí son las mismas. Guardarla NUNCA debe tumbar la operación: los casos de uso la piden después de que
// confirmar, responder o resolver ya quedaron hechos en la base y no esperan que tenga éxito.
export interface NotificacionComparativaNueva extends ContenidoNotificacionComparativo {
  // Destinatario (user id de auth).
  userId: string;
  servicioId: string;
}

export abstract class NotificadorComparativo {
  abstract notificar(notificacion: NotificacionComparativaNueva): Promise<void>;
}

// Sin notificaciones (pruebas, o si no se configura): no hace nada.
export class NotificadorComparativoNulo extends NotificadorComparativo {
  async notificar(): Promise<void> {
    // nada
  }
}

// Pide la notificación sin dejar que un fallo se propague.
export async function notificarSinFallar(notificador: NotificadorComparativo, notificacion: NotificacionComparativaNueva): Promise<void> {
  try {
    await notificador.notificar(notificacion);
  } catch {
    // El adaptador ya registra el código; aquí solo se evita que la operación falle por esto.
  }
}
