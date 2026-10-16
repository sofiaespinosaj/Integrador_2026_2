import type { MetricasCalidad } from '../domain/metricas-imagen.js';
import type { Orientacion } from '../domain/plantilla-angulos.js';
import type { Problema } from '../domain/problemas.js';

// HU13 · T18 — Puerto del validador de calidad de imagen. El resto del módulo (casos de uso, controlador) solo conoce esta clase:
// que por debajo haya `jpeg-js`, otro decodificador o un `worker_threads` es un detalle de infraestructura que se cambia en UNA clase.

export interface ResultadoValidacion {
  // false = falla dura: NO se guarda nada (ni fila ni objeto) y el conductor debe repetir la toma.
  guardable: boolean;
  // Los bytes que se almacenarán (JPEG ya limpio de metadatos y sin datos pegados al final). Solo si es guardable.
  limpio: Buffer | null;
  // true = sin ningún problema. Una toma guardable puede ser no aceptable (advertencias): se guarda y se confirma con registro.
  aceptable: boolean;
  problemas: Problema[];
  fallaDura: Problema | null;
  // null cuando la falla fue del archivo y no se llegó a medir.
  metricas: MetricasCalidad | null;
}

export abstract class ValidadorCalidadImagen {
  // `orientacion` es la que espera la plantilla para ese ángulo. No lanza por archivos malos: devuelve una falla dura.
  abstract validar(jpeg: Buffer, orientacion: Orientacion): Promise<ResultadoValidacion>;
}
