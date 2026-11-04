import { nombreCompletoDe, type ConductorLeido } from './conductor-asignado.js';

// HU44 · T-22 · RF-08, RF-09 — Resumen de verificación del conductor que ve el cliente. Este archivo NO contiene los textos del resumen: viven
// en un solo lugar (la implementación del puerto; hoy `resumen-regulatorio.SIMULADO.ts`) para que HU27, HU34 y HU35 los reemplacen por
// datos reales sin tocar la interfaz.

export interface ItemResumen {
  fuente: 'antecedentes' | 'runt' | 'simit';
  etiqueta: string;
  valor: string;
}

export interface ResumenRegulatorio {
  items: ItemResumen[];
  // Pie del resumen (la frase la define la implementación del puerto).
  pie: string;
  // Fecha de aprobación en ISO 8601, o null si no existe (hoy no hay columna; ver diseño §1d).
  verificadoAl: string | null;
  // true mientras los datos NO vengan de las consultas reales (la app lo traduce en el rótulo «Información de demostración»).
  simulado: boolean;
}

// Señal de «cuenta eliminada» (HU33): la anonimización pone nombre «Cuenta» y apellido «eliminada» y rostro_verificado = false. Basta CUALQUIERA
// de las dos (los datos reales confirman que coinciden; ver diseño §11).
export function esCuentaEliminada(c: Pick<ConductorLeido, 'nombre' | 'apellido' | 'rostroVerificado'>): boolean {
  const nombre = nombreCompletoDe(c.nombre, c.apellido).toLocaleLowerCase('es');
  return nombre === 'cuenta eliminada' || c.rostroVerificado === false;
}

// ¿Se calcula el resumen? Solo si el interruptor está encendido (D-13), el conductor está `verificado` y su cuenta no fue eliminada.
export function debeMostrarResumen(interruptorActivo: boolean, c: ConductorLeido): boolean {
  return interruptorActivo === true && c.estadoVerificacion === 'verificado' && !esCuentaEliminada(c);
}
