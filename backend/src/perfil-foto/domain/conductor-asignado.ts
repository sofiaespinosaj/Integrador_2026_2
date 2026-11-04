import type { ResumenRegulatorio } from './resumen-regulatorio.js';

// HU44 · T-15 — Qué ve el cliente de su conductor asignado (RF-05, RF-07, D-12).

// Estados del servicio en los que el cliente ve la foto del conductor: los MISMOS en que HU12 permite el rastreo en vivo
// (ESTADOS_RASTREO_PERMITIDO de supabase-servicios.repositorio.ts; un contrato de fuente exige que coincidan). Fuera de ellos
// (solicitado, entregado, finalizado, cancelado…) la privacidad del conductor se protege: no hay foto ni resumen.
export const ESTADOS_CON_CONDUCTOR_VISIBLE: readonly string[] = Object.freeze([
  'conductor_asignado',
  'en_camino_recogida',
  'inspeccion_inicial',
  'en_camino_lavadero',
  'en_lavadero',
  'lavado_en_proceso',
  'lavado_terminado',
  'en_camino_regreso',
]);

export interface ConductorLeido {
  // id de la fila de conductores (para que una implementación real del resumen consulte sus verificaciones).
  conductorId: string;
  // user_id del conductor: sirve para buscar SU foto; nunca sale en la respuesta.
  userId: string | null;
  nombre: string | null;
  apellido: string | null;
  estadoVerificacion: string | null;
  rostroVerificado: boolean;
}

export type ResultadoLecturaServicio =
  | { tipo: 'sin_perfil' } // la persona no tiene fila de cliente
  | { tipo: 'no_encontrado' } // servicio inexistente, ajeno o sin conductor
  | { tipo: 'ok'; estado: string; conductor: ConductorLeido };

// Respuesta de GET /servicios/:id/conductor. `resumenRegulatorio` es null salvo que el interruptor esté encendido y el conductor cumpla las reglas
// de debeMostrarResumen (domain/resumen-regulatorio.ts).
export interface ConductorAsignadoVista {
  conductor: { nombre: string; apellido: string; nombreCompleto: string; fotoUrl: string | null };
  resumenRegulatorio: ResumenRegulatorio | null;
}

const limpio = (t: string | null | undefined): string => (typeof t === 'string' ? t.trim().replace(/\s+/g, ' ') : '');

export function nombreCompletoDe(nombre: string | null | undefined, apellido: string | null | undefined): string {
  return [limpio(nombre), limpio(apellido)].filter((p) => p !== '').join(' ');
}
