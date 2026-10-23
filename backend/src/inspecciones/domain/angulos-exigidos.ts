import { ANGULOS_OBLIGATORIOS, PLANTILLA_ANGULOS } from './plantilla-angulos.js';

// HU18 — Las dos listas de la plantilla que el backend pasa a las funciones hu18_* (D5, D17): la base calcula qué opcionales se exigen
// según la inspección inicial cerrada del servicio. Se derivan de la plantilla v1: aquí no se escribe ningún identificador de ángulo.
export const OBLIGATORIOS_FINAL: readonly string[] = ANGULOS_OBLIGATORIOS;
export const OPCIONALES_FINAL: readonly string[] = Object.freeze(PLANTILLA_ANGULOS.filter((a) => !a.obligatorio).map((a) => a.id));
