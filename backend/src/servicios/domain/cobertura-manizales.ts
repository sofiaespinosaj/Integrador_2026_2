// HU14 — Validación de zona de cobertura estricta para Manizales, Colombia.
import { BadRequestException } from '@nestjs/common';

export const MENSAJE_FUERA_DE_COBERTURA =
  'Lo sentimos, por el momento no tenemos cobertura en esta zona';

export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

/**
 * Bounding Box envolvente de la zona urbana y suburbana de Manizales.
 * Permite descarte en O(1) de coordenadas lejanas antes del cálculo de polígono.
 */
export const BOUNDING_BOX_MANIZALES: BoundingBox = {
  minLat: 5.0000,
  maxLat: 5.1250,
  minLon: -75.5650,
  maxLon: -75.4200,
};

/**
 * Vértices del polígono perimetral de cobertura de Manizales [latitud, longitud].
 * Cubre comunas urbanas (Atardeceres, San José, Cumanday, La Estación, Ciudadela del Norte,
 * Cerro de Oro, Tesorito / Maltería, Palogrande, Universitaria, La Fuente, Macarena).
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
 * Determina si el punto [lat, lon] está contenido dentro de la geocerca poligonal.
 */
export function estaEnPoligono(
  lat: number,
  lon: number,
  poligono: readonly [number, number][] = POLIGONO_COBERTURA_MANIZALES,
): boolean {
  let dentro = false;
  const n = poligono.length;

  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = poligono[i]; // xi = lat, yi = lon
    const [xj, yj] = poligono[j];

    const intersecta =
      yi > lon !== yj > lon &&
      lat < ((xj - xi) * (lon - yi)) / (yj - yi) + xi;

    if (intersecta) dentro = !dentro;
  }

  return dentro;
}

/**
 * Evalúa si una coordenada se encuentra estrictamente dentro de la zona de cobertura de Manizales.
 */
export function estaEnZonaCoberturaManizales(latitud: number, longitud: number): boolean {
  if (typeof latitud !== 'number' || typeof longitud !== 'number') return false;
  if (!Number.isFinite(latitud) || !Number.isFinite(longitud)) return false;

  // 1. Descarte rápido por Bounding Box
  if (
    latitud < BOUNDING_BOX_MANIZALES.minLat ||
    latitud > BOUNDING_BOX_MANIZALES.maxLat ||
    longitud < BOUNDING_BOX_MANIZALES.minLon ||
    longitud > BOUNDING_BOX_MANIZALES.maxLon
  ) {
    return false;
  }

  // 2. Validación de polígono detallado
  return estaEnPoligono(latitud, longitud);
}

/**
 * Valida la cobertura y lanza BadRequestException si el punto no pertenece a Manizales.
 */
export function validarCoberturaManizales(latitud: number, longitud: number): void {
  if (!estaEnZonaCoberturaManizales(latitud, longitud)) {
    throw new BadRequestException(MENSAJE_FUERA_DE_COBERTURA);
  }
}
