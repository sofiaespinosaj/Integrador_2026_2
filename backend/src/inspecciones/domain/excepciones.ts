// HU18 — Excepciones de la inspección FINAL: un ángulo exigido que el conductor no pudo fotografiar (D5, D6). Los motivos son una lista
// CERRADA, sin texto libre; el tope de excepciones activas es PROVISIONAL (D15). Todo vive aquí, en un solo lugar: el backend pasa el tope
// a las funciones hu18_* de la base como parámetro (como p_max_intentos de HU13) y los motivos deben coincidir con el CHECK de la
// migración A (lo comprueba excepciones.spec.ts leyendo el .sql).

// PROVISIONAL, igual que UMBRALES_PROVISIONALES de HU13: es una primera estimación, pendiente de validar con Credilondon.
export const EXCEPCIONES_PROVISIONALES = true;

export const LIMITES_EXCEPCIONES = Object.freeze<{ readonly maxActivas: number }>({
  // Máximo de excepciones activas «efectivas» (las de ángulos SIN toma confirmada) por inspección final. Debe ser MENOR que el número de
  // obligatorias: hu13_cerrar_inspeccion cierra con una lista vacía, así la final nunca cierra sin fotos.
  maxActivas: 3,
});

export interface MotivoExcepcionInfo {
  readonly codigo: string;
  readonly texto: string;
}

// Causas operativas observables y sin datos personales. Sin motivo «otro»: sería un texto libre disfrazado.
export const MOTIVOS_EXCEPCION = Object.freeze([
  Object.freeze({ codigo: 'espacio_insuficiente', texto: 'No hay espacio para ubicarme frente a este ángulo' }),
  Object.freeze({ codigo: 'acceso_bloqueado', texto: 'No puedo acceder a esta parte del vehículo' }),
  Object.freeze({ codigo: 'condiciones_inseguras', texto: 'Hay condiciones inseguras para fotografiar' }),
  Object.freeze({ codigo: 'iluminacion_insuficiente', texto: 'No hay luz suficiente para una foto clara' }),
  Object.freeze({ codigo: 'falla_del_dispositivo', texto: 'Falla técnica del teléfono o de la cámara' }),
] as const);

export type MotivoExcepcion = (typeof MOTIVOS_EXCEPCION)[number]['codigo'];

const POR_CODIGO = new Map<string, MotivoExcepcionInfo>(MOTIVOS_EXCEPCION.map((m) => [m.codigo, m]));

// Usa un Map: «toString», «__proto__» y similares no existen. Solo acepta el código exacto.
export function esMotivoExcepcion(valor: unknown): valor is MotivoExcepcion {
  return typeof valor === 'string' && POR_CODIGO.has(valor);
}
