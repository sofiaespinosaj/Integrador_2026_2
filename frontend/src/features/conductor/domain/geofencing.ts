/**
 * HU12 — Cálculo de distancia geográfica y validación de Geofencing para la llegada al lavadero.
 */

export const RADIO_GEOFENCE_LAVADERO_METROS = 50;

/**
 * Calcula la distancia en metros entre dos coordenadas geográficas mediante la fórmula de Haversine.
 */
export function calcularDistanciaMetros(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371000; // Radio terrestre en metros
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function estaCercaDelLavadero(
  posicionConductor: { latitud: number; longitud: number },
  lavadero: { latitud: number; longitud: number },
  radioMaximoMetros: number = RADIO_GEOFENCE_LAVADERO_METROS,
): { estaCerca: boolean; distanciaMetros: number } {
  const dist = calcularDistanciaMetros(
    posicionConductor.latitud,
    posicionConductor.longitud,
    lavadero.latitud,
    lavadero.longitud,
  );
  return {
    estaCerca: dist <= radioMaximoMetros,
    distanciaMetros: dist,
  };
}
