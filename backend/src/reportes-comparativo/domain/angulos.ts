import { PLANTILLA_ANGULOS } from '../../inspecciones/domain/plantilla-angulos.js';

// HU19 — Los ángulos que se piden a `hu18_comparativo_final`: toda la plantilla v1, derivada de ella (aquí no se escribe ningún identificador de
// ángulo). La función devuelve una fila por cada ángulo de la lista.
export const ANGULOS_COMPARATIVO: readonly string[] = Object.freeze(PLANTILLA_ANGULOS.map((a) => a.id));
