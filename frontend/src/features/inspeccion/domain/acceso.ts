// HU13 · T50 — Punto de entrada a la inspección desde el panel del conductor. Vive aquí (no en el panel) para que el cambio a los
// archivos de HU25/HU29 sea mínimo y la regla se pueda probar sin pantallas.

// Estados del servicio en los que el conductor puede abrir la inspección: en camino a recoger (se ofrece «Iniciar inspección») o ya
// en inspección inicial (se abre la lista de ángulos).
export const ESTADOS_CON_INSPECCION = ['en_camino_recogida', 'inspeccion_inicial'] as const;

export const MENSAJE_SIN_SERVICIO_PARA_INSPECCIONAR =
  'La inspección se hace cuando vas a recoger un vehículo. Cuando tengas un servicio en camino a recoger, podrás iniciarla desde aquí.';

export interface DestinoInspeccion {
  pathname: '/inspeccion/[servicioId]';
  params: { servicioId: string; estado: string };
}

export function destinoDeInspeccion(servicio: { id: string; estado: string } | null | undefined): DestinoInspeccion | null {
  if (!servicio || typeof servicio.id !== 'string' || servicio.id.length === 0) return null;
  if (!(ESTADOS_CON_INSPECCION as readonly string[]).includes(servicio.estado)) return null;
  return { pathname: '/inspeccion/[servicioId]', params: { servicioId: servicio.id, estado: servicio.estado } };
}
