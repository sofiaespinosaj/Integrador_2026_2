// Respuesta de GET /servicios/:id/trazabilidad (HU09). Sin actor, rol ni motivo: el backend no los manda al cliente.
export interface EventoTraza {
  estado: string;
  // ISO 8601 en UTC, con la hora del servidor.
  fechaHora: string;
}

export interface Trazabilidad {
  servicioId: string;
  estado: string;
  // Hora del servidor al armar la respuesta (ISO 8601 en UTC). La app nunca usa el reloj del teléfono.
  generadoAt: string;
  // Más antiguo primero.
  eventos: EventoTraza[];
}

// Estado de la conexión en vivo (E3). En E2 la pantalla solo relee al enfocar.
export type Conexion = 'conectando' | 'en_vivo' | 'respaldo';

export type SituacionHito = 'completado' | 'actual' | 'pendiente';

export interface Hito {
  estado: string;
  nombre: string;
  situacion: SituacionHito;
  // Solo en completado y actual, y solo si el historial trae la hora (un salto del admin no deja hora: nunca se inventa).
  hora: string | null;
}

export interface Cierre {
  estado: 'cancelado' | 'servicio_finalizado';
  nombre: string;
  hora: string | null;
}

export interface LineaDeTiempo {
  // Siempre los 10 hitos activos, en el orden del flujo.
  hitos: Hito[];
  cierre: Cierre | null;
}
