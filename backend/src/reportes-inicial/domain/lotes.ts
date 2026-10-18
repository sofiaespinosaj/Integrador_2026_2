import { buscarAngulo } from '../../inspecciones/domain/plantilla-angulos.js';

// HU15 — Lotes de fotos para el análisis (RH15-06). PURO: sin base ni red.
//
// Las fotos confirmadas de la inspección se agrupan de a 5 en el orden de la plantilla de ángulos (13 fotos → 5 + 5 + 3). Una sola
// petición con las 13 saldría lenta y frágil; foto por foto serían 13 viajes. El agrupamiento es DETERMINISTA (mismo conjunto de fotos,
// mismos lotes en el mismo orden): un reintento retoma «desde el lote N» (`lotes_completados` en la base) sin repetir ni saltarse fotos.
// Dentro de cada lote las fotos llevan un ALIAS (F1, F2…): es lo único que ve el modelo, nunca los ids reales.

export const TAMANO_LOTE = 5;

export interface FotoConfirmada {
  readonly fotoId: string;
  readonly angulo: string;
}

export interface FotoDeLote extends FotoConfirmada {
  readonly alias: string;
}

export interface Lote {
  // Posición del lote (0, 1, 2…): coincide con el número de lotes completados cuando este es el siguiente a procesar.
  readonly indice: number;
  readonly fotos: readonly FotoDeLote[];
}

// Un ángulo fuera de la plantilla (otra versión) va al final, ordenado por su identificador.
const ordenDe = (angulo: string) => buscarAngulo(angulo)?.orden ?? Number.POSITIVE_INFINITY;

export function construirLotes(fotos: readonly FotoConfirmada[], tamano: number = TAMANO_LOTE): Lote[] {
  if (!Number.isInteger(tamano) || tamano < 1) throw new Error('El tamaño del lote no es válido');

  const ordenadas = [...fotos].sort((a, b) => {
    const porPlantilla = ordenDe(a.angulo) - ordenDe(b.angulo);
    // Infinity − Infinity es NaN: dos ángulos desconocidos se desempatan por identificador, no por esa resta.
    if (porPlantilla !== 0 && !Number.isNaN(porPlantilla)) return porPlantilla;
    return a.angulo.localeCompare(b.angulo) || a.fotoId.localeCompare(b.fotoId);
  });

  const lotes: Lote[] = [];
  for (let desde = 0; desde < ordenadas.length; desde += tamano) {
    lotes.push({
      indice: lotes.length,
      fotos: ordenadas.slice(desde, desde + tamano).map((f, i) => ({ alias: `F${i + 1}`, fotoId: f.fotoId, angulo: f.angulo })),
    });
  }
  return lotes;
}
