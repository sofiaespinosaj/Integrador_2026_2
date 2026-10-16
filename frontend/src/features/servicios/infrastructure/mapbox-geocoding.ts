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
/**
 * Da formato estándar colombiano a una dirección insertando el símbolo '#' si no lo tiene.
 * Ej: 'Calle 57c 10c-8' -> 'Calle 57c # 10c-8', 'Carrera 23 45-12' -> 'Carrera 23 # 45-12'.
 */
export function formatearDireccionColombiana(texto: string): string {
  const res = texto.trim();
  if (!res || res.includes('#')) return res;

  // Detectar Vía + Num (+ letras opcionales) + Espacio + Placa (ej. 'Calle 57C 10C-8')
  const patron = /^((?:Calle|Carrera|Avenida|Diagonal|Transversal)\s+\d+[a-zA-Z]?)\s+(\d+[a-zA-Z]?(?:[-–\s]+\d+)?)/i;
  const match = res.match(patron);
  if (match) {
    const resto = res.substring(match[0].length);
    return `${match[1]} # ${match[2]}${resto}`;
  }

  return res;
}

/**
 * Normaliza una dirección colombiana para enviar una consulta óptima a Mapbox:
 * - Limpia complementos de propiedad horizontal (torre, apto, bloque, etc.).
 * - Expande abreviaturas comunes (Cra -> Carrera, Cl -> Calle, etc.).
 * - Elimina el símbolo '#' o 'No.' (Mapbox indexa las placas como números directos sin '#').
 * - Normaliza ceros a la izquierda en la placa secundaria (ej. -08 -> -8).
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

  // 3. Reemplazar conectores de placa (#, No., No, N°, etc.) por espacio
  // Mapbox indexa las direcciones como 'Calle 57C 10C-8' sin el símbolo '#'
  limpia = limpia.replace(/[#№]|(?:\b(?:no|num|nro)\.?\s*)/gi, ' ');

  // 4. Normalizar ceros a la izquierda en la placa secundaria (ej. -08 -> -8, - 02 -> - 2)
  limpia = limpia.replace(/(-\s*)0+(\d+)/g, '$1$2');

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
    const latitud = feat.center?.[1] ?? feat.geometry?.coordinates?.[1] ?? 0;
    const longitud = feat.center?.[0] ?? feat.geometry?.coordinates?.[0] ?? 0;
    const estaEnManizales = estaEnZonaCoberturaManizales(latitud, longitud);

    const lugarCompleto = feat.place_name_es || feat.place_name || '';
    const partesLugar = lugarCompleto.split(',');
    const direccionBase = partesLugar[0]?.trim() || '';

    // Formatear texto principal con la placa y el numeral colombiano (#)
    let textoPrincipal = '';
    if (feat.address) {
      const nombreVia = feat.text_es || feat.text || direccionBase;
      textoPrincipal = `${nombreVia} # ${feat.address}`;
    } else {
      textoPrincipal = formatearDireccionColombiana(direccionBase);
    }

    // Texto secundario: barrio, ciudad y departamento (sin repetir la dirección)
    const textoSecundario = partesLugar.slice(1).join(',').trim() ||
      feat.context?.map((c: any) => c.text).join(', ') || '';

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

    const direccionCruda = feature.place_name_es || feature.place_name || feature.text || '';
    const primeraParte = direccionCruda.split(',')[0]?.trim() || direccionCruda;
    const direccionFormateada = feature.address
      ? `${feature.text_es || feature.text || primeraParte} # ${feature.address}`
      : formatearDireccionColombiana(primeraParte);

    const barrio = feature.context?.find((c: any) => c.id.startsWith('neighborhood') || c.id.startsWith('locality'))?.text;

    return {
      direccion: direccionFormateada,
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
