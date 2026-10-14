// HU14 — Validación de zona de cobertura estricta para Manizales, Colombia (Frontend).

export const MENSAJE_FUERA_DE_COBERTURA =
  'Lo sentimos, por el momento no tenemos cobertura en esta zona';

export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

/**
 * Bounding Box envolvente de Manizales para descarte rápido en O(1).
 */
export const BOUNDING_BOX_MANIZALES: BoundingBox = {
  minLat: 5.0000,
  maxLat: 5.1250,
  minLon: -75.5650,
  maxLon: -75.4200,
};

/**
 * Polígono perimetral de la zona urbana y suburbana de cobertura de Manizales [latitud, longitud].
 */
export const POLIGONO_COBERTURA_MANIZALES: readonly [number, number][] = [
  [5.1100, -75.5250], // Noroccidente (periferia norte / Sacatín)
  [5.1200, -75.4950], // Norte (Ciudadela del Norte / Samaria / San Sebastián)
  [5.0950, -75.4500], // Nororiente
  [5.0550, -75.4250], // Oriente extremo (Maltería / Parque Industrial)
  [5.0250, -75.4350], // Suroriente (La Enea / Zona Juanchito)
  [5.0050, -75.4750], // Sur (Lusitania / enlace La Florida)
  [5.0200, -75.5250], // Suroccidente (Terminal / Panamericana / Estación Uribe)
  [5.0500, -75.5550], // Occidente (La Francia / Villa Pilar)
  [5.0850, -75.5500], // Noroccidente (Chipre)
];

/**
 * Algoritmo Ray-Casting (Point-in-Polygon).
 */
export function estaEnPoligono(
  lat: number,
  lon: number,
  poligono: readonly [number, number][] = POLIGONO_COBERTURA_MANIZALES,
): boolean {
  let dentro = false;
  const n = poligono.length;

  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = poligono[i];
    const [xj, yj] = poligono[j];

    const intersecta =
      yi > lon !== yj > lon &&
      lat < ((xj - xi) * (lon - yi)) / (yj - yi) + xi;

    if (intersecta) dentro = !dentro;
  }

  return dentro;
}

/**
 * Determina si unas coordenadas corresponden a la zona de cobertura de Manizales.
 */
export function estaEnZonaCoberturaManizales(latitud: number, longitud: number): boolean {
  if (typeof latitud !== 'number' || typeof longitud !== 'number') return false;
  if (!Number.isFinite(latitud) || !Number.isFinite(longitud)) return false;

  if (
    latitud < BOUNDING_BOX_MANIZALES.minLat ||
    latitud > BOUNDING_BOX_MANIZALES.maxLat ||
    longitud < BOUNDING_BOX_MANIZALES.minLon ||
    longitud > BOUNDING_BOX_MANIZALES.maxLon
  ) {
    return false;
  }

  return estaEnPoligono(latitud, longitud);
}
