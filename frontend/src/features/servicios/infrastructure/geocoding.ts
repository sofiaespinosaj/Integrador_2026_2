export interface CoordenadasGeocoding {
  latitud: number;
  longitud: number;
}

export type CalidadGeocoding = 'exacta' | 'aproximada' | 'no_encontrado';

export interface RespuestaGeocoding {
  calidad: CalidadGeocoding;
  coordenadas?: CoordenadasGeocoding;
  mensaje: string;
}

// Bounding box de Manizales y zona metropolitana:
const MIN_LAT = 4.90;
const MAX_LAT = 5.25;
const MIN_LON = -75.70;
const MAX_LON = -75.35;

// Categorías de Nominatim que representan entidades territoriales amplias (NO direcciones)
const TIPOS_EXCLUIDOS = new Set([
  'city',
  'town',
  'administrative',
  'state',
  'country',
  'county',
  'boundary',
  'municipality',
  'region',
]);

/**
 * Normaliza una dirección colombiana para facilitar su búsqueda en OpenStreetMap / Nominatim.
 * - Limpia complementos de propiedad horizontal (torre, apto, bloque, etc.)
 * - Expande abreviaturas comunes (Cra -> Carrera, Cl -> Calle, etc.)
 * - Genera candidatos de consulta ordenados de mayor a menor especificidad.
 */
function generarConsultasNominatim(direccion: string): string[] {
  let limpia = direccion.trim();

  // 1. Eliminar complementos de copropiedad que confunden a Nominatim
  limpia = limpia.replace(
    /[,(]?\s*\b(?:torre|apto|apartamento|int|interior|bloque|bl|casa|piso|local|mz|manzana|lote|bodega)\b\s*[a-zA-Z0-9-].*/i,
    '',
  ).trim();

  // 2. Normalizar abreviaturas de tipos de vía
  limpia = limpia
    .replace(/\b(?:cra|cr|kra|k)\b\.?/gi, 'Carrera')
    .replace(/\b(?:cl|cll|c)\b\.?/gi, 'Calle')
    .replace(/\b(?:av|avda)\b\.?/gi, 'Avenida')
    .replace(/\b(?:dg|diag)\b\.?/gi, 'Diagonal')
    .replace(/\b(?:tv|trans)\b\.?/gi, 'Transversal');

  const consultas: string[] = [];

  // 3. Detectar estructura típica colombiana: TipoVia + NumeroPrincipal + [# o con] + NumeroSecundario
  // Ej: "Carrera 23 # 45-12" o "Calle 50 # 25-10" o "Carrera 23 45-12"
  const patronInterseccion =
    /^(Carrera|Calle|Avenida|Diagonal|Transversal)\s+(\d+[a-zA-Z]?)\s*(?:#|con|y|\s+)\s*(\d+[a-zA-Z]?)(?:[-–\s]+(\d+))?/i;
  const match = limpia.match(patronInterseccion);

  if (match) {
    const viaPrincipal = match[1];
    const numPrincipal = match[2];
    const numSecundario = match[3];

    // En Colombia, si la principal es Carrera, la transversal suele ser Calle (y viceversa)
    const viaSecundariaInversa =
      viaPrincipal.toLowerCase() === 'carrera' ? 'Calle' : 'Carrera';

    // Candidato 1: Intersección explícita ("Carrera 23 con Calle 45, Manizales")
    consultas.push(`${viaPrincipal} ${numPrincipal} con ${viaSecundariaInversa} ${numSecundario}, Manizales, Caldas, Colombia`);
    // Candidato 2: Intersección con "y" ("Carrera 23 y Calle 45, Manizales")
    consultas.push(`${viaPrincipal} ${numPrincipal} y ${viaSecundariaInversa} ${numSecundario}, Manizales, Caldas, Colombia`);
    // Candidato 3: Nomenclatura limpia sin símbolo numeral ("Carrera 23 45, Manizales")
    consultas.push(`${viaPrincipal} ${numPrincipal} ${numSecundario}, Manizales, Caldas, Colombia`);
    // Candidato 4: Solo la vía principal identificada ("Carrera 23, Manizales")
    consultas.push(`${viaPrincipal} ${numPrincipal}, Manizales, Caldas, Colombia`);
  }

  // Candidato directo: texto limpio con "#" removido
  const limpiaSinNumeral = limpia.replace(/#/g, '').replace(/\s+/g, ' ').trim();
  if (limpiaSinNumeral && !consultas.includes(`${limpiaSinNumeral}, Manizales, Caldas, Colombia`)) {
    consultas.push(`${limpiaSinNumeral}, Manizales, Caldas, Colombia`);
  }

  // Si no coincidió con ninguna regla especial, agregar la consulta base
  if (consultas.length === 0) {
    consultas.push(`${limpia}, Manizales, Caldas, Colombia`);
  }

  return consultas;
}

/**
 * Evalúa un ítem retornado por Nominatim para clasificar su calidad geográfica.
 */
function evaluarItemNominatim(item: any): { calidad: CalidadGeocoding; coords: CoordenadasGeocoding } | null {
  if (!item || !item.lat || !item.lon) return null;

  const lat = parseFloat(item.lat);
  const lon = parseFloat(item.lon);

  if (isNaN(lat) || isNaN(lon)) return null;

  // 1. Debe estar en el área de Manizales o su entorno metropolitano
  if (lat < MIN_LAT || lat > MAX_LAT || lon < MIN_LON || lon > MAX_LON) {
    return null;
  }

  const addresstype = (item.addresstype || '').toLowerCase();
  const type = (item.type || '').toLowerCase();
  const itemClass = (item.class || '').toLowerCase();
  const placeRank = typeof item.place_rank === 'number' ? item.place_rank : 0;

  // 2. Descartar si solo encontró la ciudad, estado o límite administrativo
  if (TIPOS_EXCLUIDOS.has(addresstype) || TIPOS_EXCLUIDOS.has(type) || (placeRank > 0 && placeRank <= 16)) {
    return null;
  }

  const coords = { latitud: lat, longitud: lon };

  // 3. Precisión exacta: Edificación, número de casa, punto de interés con alta rank
  if (
    addresstype === 'building' ||
    addresstype === 'house' ||
    itemClass === 'building' ||
    type === 'house' ||
    placeRank >= 28
  ) {
    return { calidad: 'exacta', coords };
  }

  // 4. Precisión aproximada: Calle, vía, cruce, barrio residencial
  return { calidad: 'aproximada', coords };
}

/**
 * Consulta la API pública de Nominatim aplicando normalización colombiana y
 * validación estricta de precisión.
 */
export async function buscarCoordenadasNominatim(direccion: string): Promise<RespuestaGeocoding> {
  const consultas = generarConsultasNominatim(direccion);

  for (let i = 0; i < consultas.length; i++) {
    const consulta = consultas[i]!
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
      consulta,
    )}&limit=3&countrycodes=co&viewbox=-75.65,5.17,-75.40,4.98`;

    try {
      const respuesta = await fetch(url, {
        headers: {
          'User-Agent': 'LavaCarTi-App/1.0 (soporte@lavacarti.com)',
          Accept: 'application/json',
        },
      });

      if (!respuesta.ok) continue;

      const data = await respuesta.json();
      if (!Array.isArray(data) || data.length === 0) continue;

      for (const item of data) {
        const evaluado = evaluarItemNominatim(item);
        if (evaluado) {
          if (evaluado.calidad === 'exacta') {
            return {
              calidad: 'exacta',
              coordenadas: evaluado.coords,
              mensaje: 'Dirección localizada con precisión.',
            };
          } else {
            return {
              calidad: 'aproximada',
              coordenadas: evaluado.coords,
              mensaje:
                'Vía aproximada localizada. Por favor, arrastra el mapa para situar el pin en tu puerta exacta.',
            };
          }
        }
      }
    } catch (error) {
      console.warn(`[Geocoding] Error en consulta #${i + 1}:`, error);
    }
  }

  return {
    calidad: 'no_encontrado',
    mensaje:
      'No pudimos ubicar la dirección exacta automáticamente. Por favor, mueve el mapa para posicionar el pin manualmente.',
  };
}
