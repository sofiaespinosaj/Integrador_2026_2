// HU14 — Integración con Mapbox Geocoding & Search API v5 y normalización de nomenclatura colombiana.
import { MAPBOX_CONFIG } from '@/core/config/mapbox';
import { estaEnZonaCoberturaManizales } from '../domain/cobertura';

export interface SugerenciaDireccion {
  id: string;
  textoPrincipal: string;
  textoSecundario: string;
  direccionCompleta: string;
  coordenadas: {
    latitud: number;
    longitud: number;
  };
  estaEnManizales: boolean;
}

export interface ResultadoGeocodificacionInversa {
  direccion: string;
  barrio?: string;
  estaEnManizales: boolean;
  coordenadas: {
    latitud: number;
    longitud: number;
  };
}

/**
 * Normaliza abreviaturas comunes y estructuras de direcciones colombianas
 * (ej. Cra -> Carrera, Cl -> Calle, C, Bis, etc.).
 */
export function normalizarNomenclaturaColombiana(direccion: string): string {
  let limpia = direccion.trim();

  // 1. Descartar complementos de propiedad horizontal para la geocodificación
  limpia = limpia.replace(
    /[,(]?\s*\b(?:torre|apto|apartamento|int|interior|bloque|bl|casa|piso|local|mz|manzana|lote|bodega)\b\s*[a-zA-Z0-9-].*/i,
    '',
  ).trim();

  // 2. Normalizar tipo de vía abreviado solo si no está ya la palabra completa
  if (!/^(?:calle|carrera|avenida|diagonal|transversal)\b/i.test(limpia)) {
    limpia = limpia
      .replace(/^(?:cra|cr|kra)\.?\s*/i, 'Carrera ')
      .replace(/^k\.?\s+(?=\d)/i, 'Carrera ')
      .replace(/^cll\.?\s*/i, 'Calle ')
      .replace(/^cl\.?\s*/i, 'Calle ')
      .replace(/^c\.?\s+(?=\d)/i, 'Calle ')
      .replace(/^(?:avda|av)\.?\s*/i, 'Avenida ')
      .replace(/^(?:diag|dg)\.?\s*/i, 'Diagonal ')
      .replace(/^(?:trans|tv)\.?\s*/i, 'Transversal ');
  }

  return limpia.replace(/\s+/g, ' ').trim();
}

/**
 * Prepara la cadena de búsqueda para Mapbox: si no incluye explícitamente Manizales,
 * le añade el contexto local de Manizales, Caldas, Colombia para priorizar aciertos.
 */
export function prepararConsultaMapbox(query: string): string {
  const normalizada = normalizarNomenclaturaColombiana(query);
  if (!normalizada) return '';

  const tieneCiudad = /\b(?:manizales|caldas|colombia)\b/i.test(normalizada);
  if (!tieneCiudad) {
    return `${normalizada}, Manizales, Caldas, Colombia`;
  }
  return normalizada;
}

/**
 * Busca sugerencias de dirección en tiempo real usando Mapbox Places Geocoding API v5.
 * - Restringe al país Colombia (country: 'co').
 * - Aplica sesgo de proximidad (proximity) basado en GPS o centro de Manizales.
 * - Soporta cancelación vía AbortSignal para debounce óptimo.
 */
export async function buscarSugerenciasMapbox(
  query: string,
  proximidad?: { latitud: number; longitud: number },
  signal?: AbortSignal,
): Promise<SugerenciaDireccion[]> {
  const textoLimpio = query.trim();
  if (textoLimpio.length < 3) return [];

  const consulta = prepararConsultaMapbox(textoLimpio);
  const lon = proximidad?.longitud ?? MAPBOX_CONFIG.defaultCenter.longitud;
  const lat = proximidad?.latitud ?? MAPBOX_CONFIG.defaultCenter.latitud;

  const url = `${MAPBOX_CONFIG.geocodingApiUrl}/${encodeURIComponent(consulta)}.json?` +
    new URLSearchParams({
      access_token: MAPBOX_CONFIG.accessToken,
      country: MAPBOX_CONFIG.pais,
      types: 'address,poi,neighborhood,locality',
      proximity: `${lon},${lat}`,
      autocomplete: 'true',
      language: 'es',
      limit: '5',
    }).toString();

  const respuesta = await fetch(url, { signal });
  if (!respuesta.ok) {
    throw new Error(`Error en Mapbox Geocoding API: ${respuesta.status}`);
  }

  const data = await respuesta.json();
  const features = data.features ?? [];

  return features.map((feat: any): SugerenciaDireccion => {
    const latitud = feat.center[1];
    const longitud = feat.center[0];
    const estaEnManizales = estaEnZonaCoberturaManizales(latitud, longitud);

    // Formatear texto principal y contexto secundario
    const textoPrincipal = feat.text_es || feat.text || feat.place_name_es || feat.place_name;
    const lugarCompleto = feat.place_name_es || feat.place_name || '';

    // Si el texto principal es parte del lugar completo, extraer el resto como secundario
    let textoSecundario = '';
    if (lugarCompleto.startsWith(textoPrincipal)) {
      textoSecundario = lugarCompleto.substring(textoPrincipal.length).replace(/^[,\s]+/, '');
    } else {
      textoSecundario = feat.context?.map((c: any) => c.text).join(', ') || '';
    }

    return {
      id: feat.id,
      textoPrincipal,
      textoSecundario,
      direccionCompleta: lugarCompleto,
      coordenadas: { latitud, longitud },
      estaEnManizales,
    };
  });
}

/**
 * Geocodificación Inversa: Convierte coordenadas (latitud, longitud) obtenidas al mover el pin
 * en una dirección física colombiana legible y valida la cobertura.
 */
export async function geocodificarInversaMapbox(
  latitud: number,
  longitud: number,
  signal?: AbortSignal,
): Promise<ResultadoGeocodificacionInversa> {
  const estaEnManizales = estaEnZonaCoberturaManizales(latitud, longitud);

  const url = `${MAPBOX_CONFIG.geocodingApiUrl}/${longitud},${latitud}.json?` +
    new URLSearchParams({
      access_token: MAPBOX_CONFIG.accessToken,
      country: MAPBOX_CONFIG.pais,
      types: 'address,poi,neighborhood,locality',
      language: 'es',
      limit: '1',
    }).toString();

  try {
    const respuesta = await fetch(url, { signal });
    if (!respuesta.ok) {
      throw new Error(`Error en Reverse Geocoding: ${respuesta.status}`);
    }

    const data = await respuesta.json();
    const feature = data.features?.[0];

    if (!feature) {
      return {
        direccion: `Ubicación (${latitud.toFixed(4)}, ${longitud.toFixed(4)})`,
        estaEnManizales,
        coordenadas: { latitud, longitud },
      };
    }

    const direccion = feature.place_name_es || feature.place_name || feature.text || '';
    const barrio = feature.context?.find((c: any) => c.id.startsWith('neighborhood') || c.id.startsWith('locality'))?.text;

    return {
      direccion: direccion.split(',')[0]?.trim() || direccion,
      barrio,
      estaEnManizales,
      coordenadas: { latitud, longitud },
    };
  } catch (error) {
    if ((error as any)?.name === 'AbortError') {
      throw error;
    }
    return {
      direccion: `Ubicación (${latitud.toFixed(4)}, ${longitud.toFixed(4)})`,
      estaEnManizales,
      coordenadas: { latitud, longitud },
    };
  }
}
