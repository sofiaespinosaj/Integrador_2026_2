// HU08 – Puerto de notificación en tiempo real para la asignación de conductores.
// La implementación concreta usa Supabase Realtime (broadcast).

export interface PayloadOferta {
  ofertaId: string; // UUID único del evento (para idempotencia en el cliente)
  servicioId: string;
  cliente: { nombre: string };
  vehiculo: { placa: string; marca: string; linea: string };
  puntoRecogida: { latitud: number; longitud: number; direccion: string };
  puntoLavado: { latitud: number; longitud: number };
  distanciaRecogidaM: number; // metros desde el conductor al punto de recogida
  tiempoEstimadoMinutos?: number;
  gananciaEstimada: number; // en COP
}

export interface PayloadEstadoServicio {
  servicioId: string;
  nuevoEstado: string;
  conductorId?: string;
}

export abstract class AsignacionBroadcastGateway {
  /** Publica la oferta a cada conductor en su propio canal. */
  abstract broadcastOferta(conductorIds: string[], payload: PayloadOferta): Promise<void>;

  /** Notifica a los suscriptores el cambio de estado del servicio (ej. conductor_asignado). */
  abstract broadcastEstado(payload: PayloadEstadoServicio): Promise<void>;
}
