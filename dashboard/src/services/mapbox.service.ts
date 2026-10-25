/**
 * Servicio de Geocodificación y Búsqueda de Direcciones de Mapbox para el Dashboard Web.
 * Normaliza nomenclatura colombiana (Cra, Cl, #, etc.) y prioriza Manizales / Caldas.
 */

const TOKEN_FALLBACK =
  'pk.eyJ1IjoibGF2YWF1dG9zZmxhc2h3YXNoMSIsImEiOiJjbXY4ODVuZmYwZnBtMnhvbDFwcnYxc3kxIn0.v_tfYQR4IdfGZk5hZwd-Tg';

export const MAPBOX_TOKEN =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_MAPBOX_ACCESS_TOKEN) || TOKEN_FALLBACK;

export interface SugerenciaDireccionMapbox {
  id: string;
  direccion: string;
  barrio?: string;
  coordenadas: {
    latitud: number;
    longitud: number;
  };
  enManizales: boolean;
}

/**
 * Normaliza la nomenclatura colombiana común insertando '#' si falta.
 * Ej: 'Calle 57c 10c-8' -> 'Calle 57C # 10C-8'
 */
export function formatearDireccionColombiana(texto: string): string {
  const res = texto.trim();
  if (!res || res.includes('#')) return res;

  const patron = /^((?:Calle|Carrera|Avenida|Diagonal|Transversal)\s+\d+[a-zA-Z]?)\s+(\d+[a-zA-Z]?(?:[-–\s]+\d+)?)/i;
  const match = res.match(patron);
  if (match) {
    const resto = res.substring(match[0].length);
    return `${match[1]} # ${match[2]}${resto}`;
  }

  return res;
}

/**
 * Limpia y expande abreviaturas comunes para enviar a Mapbox Search.
 */
function prepararConsultaMapbox(texto: string): string {
  let limpia = texto.trim();
  limpia = limpia.replace(/\b(?:cra|cr|kr|kra)\.?\b/gi, 'Carrera');
  limpia = limpia.replace(/\b(?:cl|cll)\.?\b/gi, 'Calle');
  limpia = limpia.replace(/\b(?:av|av\.)\b/gi, 'Avenida');
  limpia = limpia.replace(/\b(?:diag|dg)\.?\b/gi, 'Diagonal');
  limpia = limpia.replace(/\b(?:trans|tv)\.?\b/gi, 'Transversal');
  limpia = limpia.replace(/[#№]/g, ' ');
  limpia = limpia.replace(/\s+/g, ' ').trim();
  return limpia;
}

/**
 * Consulta la API de Mapbox Places Geocoding en tiempo real.
 */
export async function buscarDireccionesMapbox(
  consulta: string,
): Promise<SugerenciaDireccionMapbox[]> {
  const limpia = prepararConsultaMapbox(consulta);
  if (limpia.length < 3) return [];

  const url = new URL(`https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(limpia)}.json`);
  url.searchParams.set('access_token', MAPBOX_TOKEN);
  url.searchParams.set('country', 'co');
  // Proximidad centrada en Manizales
  url.searchParams.set('proximity', '-75.5173,5.0689');
  url.searchParams.set('types', 'address,poi,neighborhood,locality');
  url.searchParams.set('autocomplete', 'true');
  url.searchParams.set('language', 'es');
  url.searchParams.set('limit', '5');

  try {
    const resp = await fetch(url.toString());
    if (!resp.ok) return [];

    const data = await resp.json();
    if (!Array.isArray(data.features)) return [];

    return data.features.map((feature: any) => {
      const [longitud, latitud] = feature.center || [-75.5173, 5.0689];
      const contexto = Array.isArray(feature.context) ? feature.context : [];
      const lugarContext = contexto.find((c: any) => c.id?.startsWith('place') || c.id?.startsWith('locality'));
      const barrioContext = contexto.find((c: any) => c.id?.startsWith('neighborhood'));

      const enManizales =
        (feature.place_name || '').toLowerCase().includes('manizales') ||
        (lugarContext?.text || '').toLowerCase().includes('manizales');

      const lugarCompleto = feature.place_name_es || feature.place_name || '';
      const partesLugar = lugarCompleto.split(',');
      const direccionBase = partesLugar[0]?.trim() || '';

      // Formatear texto principal con la placa y el numeral colombiano (#)
      let direccionNormalizada = '';
      if (feature.address) {
        const nombreVia = feature.text_es || feature.text || direccionBase;
        direccionNormalizada = `${nombreVia} # ${feature.address}`;
      } else {
        direccionNormalizada = formatearDireccionColombiana(direccionBase);
      }

      const barrioTexto = barrioContext?.text || lugarContext?.text || (partesLugar[1]?.trim() ?? 'Manizales');

      return {
        id: feature.id || `${latitud}-${longitud}`,
        direccion: direccionNormalizada,
        barrio: barrioTexto,
        coordenadas: { latitud, longitud },
        enManizales,
      };
    });
  } catch (error) {
    console.warn('[buscarDireccionesMapbox] Error consultando Mapbox API:', error);
    return [];
  }
}
