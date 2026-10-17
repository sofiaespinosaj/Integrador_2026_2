// HU13 — Plantilla de ángulos de la inspección fotográfica, como DATO versionado (no condicionales dispersos).
// La entrega el backend a la app (GET /servicios/:id/inspeccion): la app no guarda una copia que pueda divergir. La HU18 (fotos
// finales) reutiliza la misma lista. La lista y las orientaciones son una PROPUESTA: la decisión final es de Credilondon.
// Cambiar la lista = subir VERSION_PLANTILLA (la inspección guarda con qué versión se cerró).

export const VERSION_PLANTILLA = 1;

export const ORIENTACIONES = ['apaisada', 'vertical', 'cualquiera'] as const;
export type Orientacion = (typeof ORIENTACIONES)[number];

// Silueta que dibuja la app (vistas de React Native, sin dependencias) como guía de encuadre.
export type SiluetaId = 'frente' | 'trasera' | 'lateral' | 'capo' | 'rueda' | 'tablero' | 'interior' | 'baul';

export interface AnguloPlantilla {
  // Identificador estable (varchar(50) en la base, sin CHECK: se valida aquí). «frontal» es el que ya usa el script de la HU33.
  readonly id: string;
  readonly etiqueta: string;
  readonly instruccion: string;
  readonly obligatorio: boolean;
  // Orientación esperada de la foto; la relación de aspecto se evalúa POR ÁNGULO, no con una regla global.
  readonly orientacion: Orientacion;
  readonly silueta: SiluetaId;
  readonly orden: number;
}

const angulo = (a: AnguloPlantilla): AnguloPlantilla => Object.freeze(a);

export const PLANTILLA_ANGULOS: readonly AnguloPlantilla[] = Object.freeze([
  angulo({ id: 'frontal', etiqueta: 'Frente', instruccion: 'Párate frente al vehículo y encuadra toda la parte delantera.', obligatorio: true, orientacion: 'apaisada', silueta: 'frente', orden: 1 }),
  angulo({ id: 'trasera', etiqueta: 'Trasera', instruccion: 'Párate detrás del vehículo y encuadra toda la parte trasera.', obligatorio: true, orientacion: 'apaisada', silueta: 'trasera', orden: 2 }),
  angulo({ id: 'lateral_izquierdo', etiqueta: 'Lateral izquierdo', instruccion: 'Ponte al lado izquierdo y encuadra el vehículo completo.', obligatorio: true, orientacion: 'apaisada', silueta: 'lateral', orden: 3 }),
  angulo({ id: 'lateral_derecho', etiqueta: 'Lateral derecho', instruccion: 'Ponte al lado derecho y encuadra el vehículo completo.', obligatorio: true, orientacion: 'apaisada', silueta: 'lateral', orden: 4 }),
  angulo({ id: 'capo', etiqueta: 'Capó', instruccion: 'Toma el capó desde arriba, de modo que se vea completo.', obligatorio: true, orientacion: 'apaisada', silueta: 'capo', orden: 5 }),
  angulo({ id: 'rueda_delantera_izquierda', etiqueta: 'Rueda delantera izquierda', instruccion: 'Acércate a la rueda y encuadra el rin y la llanta.', obligatorio: true, orientacion: 'cualquiera', silueta: 'rueda', orden: 6 }),
  angulo({ id: 'rueda_delantera_derecha', etiqueta: 'Rueda delantera derecha', instruccion: 'Acércate a la rueda y encuadra el rin y la llanta.', obligatorio: true, orientacion: 'cualquiera', silueta: 'rueda', orden: 7 }),
  angulo({ id: 'rueda_trasera_izquierda', etiqueta: 'Rueda trasera izquierda', instruccion: 'Acércate a la rueda y encuadra el rin y la llanta.', obligatorio: true, orientacion: 'cualquiera', silueta: 'rueda', orden: 8 }),
  angulo({ id: 'rueda_trasera_derecha', etiqueta: 'Rueda trasera derecha', instruccion: 'Acércate a la rueda y encuadra el rin y la llanta.', obligatorio: true, orientacion: 'cualquiera', silueta: 'rueda', orden: 9 }),
  angulo({ id: 'tablero', etiqueta: 'Tablero', instruccion: 'Toma el tablero desde el asiento del conductor, con todo el panel a la vista.', obligatorio: true, orientacion: 'apaisada', silueta: 'tablero', orden: 10 }),
  angulo({ id: 'asientos', etiqueta: 'Asientos', instruccion: 'Toma los asientos. Si el vehículo no los tiene a la vista, puedes omitir esta foto.', obligatorio: false, orientacion: 'cualquiera', silueta: 'interior', orden: 11 }),
  angulo({ id: 'baul', etiqueta: 'Baúl', instruccion: 'Abre el baúl y toma su interior. Si el vehículo no tiene baúl, puedes omitir esta foto.', obligatorio: false, orientacion: 'cualquiera', silueta: 'baul', orden: 12 }),
  angulo({ id: 'habitaculo', etiqueta: 'Habitáculo', instruccion: 'Toma el interior completo del vehículo desde la puerta.', obligatorio: false, orientacion: 'apaisada', silueta: 'interior', orden: 13 }),
]);

export const ANGULOS_OBLIGATORIOS: readonly string[] = Object.freeze(
  PLANTILLA_ANGULOS.filter((a) => a.obligatorio).map((a) => a.id),
);

const PORID = new Map(PLANTILLA_ANGULOS.map((a) => [a.id, a]));

// Devuelve el ángulo o undefined. Usa un Map: «toString», «__proto__» y similares no existen.
export function buscarAngulo(id: string): AnguloPlantilla | undefined {
  return PORID.get(id);
}
