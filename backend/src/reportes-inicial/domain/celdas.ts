// HU15 · D10 · RH15-14 — Ubicación de un hallazgo de IA como una CELDA de una cuadrícula 3×3 de la IMAGEN (no con coordenadas, que un modelo de lenguaje no
// da con precisión). PURO: sin base ni red. El servidor convierte la celda a la zona `[x, y, ancho, alto]` que ya guarda la base (sin migración), con las MISMAS
// franjas que la app (frontend/src/features/reporte-inicial/domain/formulario.ts): tres franjas que suman exactamente 1.
//
// Las celdas son de la imagen tal como se ve: `left` es la mitad izquierda de la FOTO, aunque ahí quede el lado derecho del carro.
export const CELDAS_IA = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'] as const;
export type CeldaIa = (typeof CELDAS_IA)[number];

export interface ZonaDeCelda {
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
  readonly alto: number;
}

const INICIOS = [0, 0.3333, 0.6667] as const;
const ANCHOS = [0.3333, 0.3334, 0.3333] as const;

// Las 9 celdas por posición: fila 0 = arriba, columna 0 = izquierda.
export function zonaDeCelda(celda: CeldaIa): ZonaDeCelda {
  const indice = CELDAS_IA.indexOf(celda);
  const fila = Math.floor(indice / 3);
  const columna = indice % 3;
  return { x: INICIOS[columna]!, y: INICIOS[fila]!, ancho: ANCHOS[columna]!, alto: ANCHOS[fila]! };
}

// Lo que el modelo escribió → una de las 9 celdas, o null. Tolera mayúsculas, espacios alrededor y «top left» / «top_left»; nada más se adivina.
export function leerCelda(bruta: unknown): CeldaIa | null {
  if (typeof bruta !== 'string') return null;
  const limpia = bruta.trim().toLowerCase().replace(/[\s_]+/g, '-');
  return (CELDAS_IA as readonly string[]).includes(limpia) ? (limpia as CeldaIa) : null;
}

const franja = (n: number) => (n < INICIOS[1] ? 0 : n < INICIOS[2] ? 1 : 2);

// La celda que contiene el punto (x, y) en 0–1, con las mismas franjas; los bordes pertenecen a la celda SIGUIENTE. Fuera de la imagen o no numérico → null.
// Es la regla de «ubicado bien» de design.md §14: la celda del modelo debe ser la que contiene el CENTRO de la caja de la verdad.
export function celdaDelPunto(x: number, y: number): CeldaIa | null {
  const valido = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;
  if (!valido(x) || !valido(y)) return null;
  return CELDAS_IA[franja(y) * 3 + franja(x)]!;
}
