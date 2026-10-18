// HU12 — Integración con Mapbox Directions API v5 para trazado dinámico de rutas en vivo.
import { MAPBOX_CONFIG } from '@/core/config/mapbox';

export interface PuntoCoordenada {
  latitud: number;
  longitud: number;
}

export interface RutaDirections {
  coordenadasGeoJson: [number, number][]; // Array de [longitud, latitud]
  distanciaMetros: number;
  duracionSegundos: number;
  duracionMinutos: number;
}

/**
 * Consulta la ruta de conducción óptima entre dos puntos geográficos mediante Mapbox Directions API v5.
 */
export async function consultarRutaMapbox(
  origen: PuntoCoordenada,
  destino: PuntoCoordenada,
  signal?: AbortSignal,
): Promise<RutaDirections | null> {
  const lonOrigen = Number(origen.longitud);
  const latOrigen = Number(origen.latitud);
  const lonDestino = Number(destino.longitud);
  const latDestino = Number(destino.latitud);

  if (
    Number.isNaN(lonOrigen) ||
    Number.isNaN(latOrigen) ||
    Number.isNaN(lonDestino) ||
    Number.isNaN(latDestino)
  ) {
    return null;
  }

  const url =
    `${MAPBOX_CONFIG.directionsApiUrl}/${lonOrigen},${latOrigen};${lonDestino},${latDestino}?` +
    new URLSearchParams({
      access_token: MAPBOX_CONFIG.accessToken,
      geometries: 'geojson',
      overview: 'full',
      steps: 'false',
    }).toString();

  try {
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw new Error(`Error en Mapbox Directions API: ${res.status}`);
    }

    const data = await res.json();
    const ruta = data.routes?.[0];
    if (!ruta || !ruta.geometry?.coordinates) return null;

    return {
      coordenadasGeoJson: ruta.geometry.coordinates,
      distanciaMetros: Math.round(ruta.distance || 0),
      duracionSegundos: Math.round(ruta.duration || 0),
      duracionMinutos: Math.max(1, Math.round((ruta.duration || 0) / 60)),
    };
  } catch (error) {
    if ((error as any)?.name === 'AbortError') throw error;
    return null;
  }
}
