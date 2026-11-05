// HUM3 — DTO de Conductor Disponible en Vivo para Mapa de Monitoreo

export interface ConductorEnVivoDto {
  id: string;
  nombreCompleto: string;
  telefono: string | null;
  estadoDisponibilidad: string;
  latitud: number;
  longitud: number;
  ultimaActualizacion: string;
}

