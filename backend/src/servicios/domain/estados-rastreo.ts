// HU12 — Estados del servicio en los que se permite el rastreo en vivo del conductor y, por la misma razón de privacidad, se le muestra al
// cliente su foto y su nombre (HU44). Una sola lista, usada por el seguimiento (supabase-servicios.repositorio.ts) y por perfil-foto.
// Fuera de ellos (solicitado, entregado, finalizado, cancelado…) la privacidad del conductor se protege.
export const ESTADOS_RASTREO_PERMITIDO: readonly string[] = Object.freeze([
  'conductor_asignado',
  'en_camino_recogida',
  'inspeccion_inicial',
  'en_camino_lavadero',
  'en_lavadero',
  'lavado_en_proceso',
  'lavado_terminado',
  'en_camino_regreso',
]);
