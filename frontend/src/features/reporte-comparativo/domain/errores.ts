// HU19 · T37 — Mensajes en español para cada `code` que devuelve el backend del reporte comparativo (y tres propios de la app: sin conexión, tiempo agotado y
// respuesta inválida). Una prueba de contrato lee los códigos del backend: si allá se agrega uno y aquí no, falla.

export const MENSAJE_GENERICO = 'No pudimos completar la operación. Intenta de nuevo.';

export const MENSAJES_POR_CODIGO: Readonly<Record<string, string>> = Object.freeze({
  // Acceso
  NO_ENCONTRADO: 'No encontramos este servicio.',
  REPORTE_NO_ENCONTRADO: 'No encontramos este reporte.',
  PROHIBIDO: 'No tienes permiso para esta operación.',
  // Estado
  ESTADO_SERVICIO_INVALIDO: 'El reporte comparativo solo se hace con el servicio en camino de regreso.',
  SIN_COMPARACION: 'Sin comparación: este servicio no tiene la inspección final cerrada.',
  REPORTE_GENERANDO: 'El reporte se está generando. Espera un momento.',
  REPORTE_NO_ADMITE_CAMBIOS: 'El reporte ya no admite este cambio. Vuelve a cargarlo.',
  QUEDAN_SIN_AUDITAR: 'Revisa las diferencias propuestas y marca todos los ángulos antes de confirmar.',
  REPORTE_NO_PENDIENTE: 'El reporte no está pendiente de tu respuesta.',
  DECISION_YA_REGISTRADA: 'Ya registraste una respuesta distinta para este reporte.',
  REPORTE_NO_VALIDADO: 'Falta que el cliente valide el reporte comparativo o que administración lo resuelva.',
  // Entrada
  ANGULO_NO_CORRESPONDE: 'El ángulo, la foto o el hallazgo no corresponden a este reporte.',
  DESACUERDO_SIN_COMENTARIO: 'Para no estar de acuerdo, escribe un comentario.',
  MOTIVO_CORTO: 'El motivo debe tener al menos 10 caracteres.',
  DATOS_INVALIDOS: 'Revisa los datos e inténtalo de nuevo.',
  // Límites y servicio
  DEMASIADAS_PETICIONES: 'Demasiados intentos. Espera unos segundos.',
  NO_DISPONIBLE: MENSAJE_GENERICO,
  // Propios de la app (no los devuelve el backend)
  SIN_CONEXION: 'Sin conexión. Revisa tu internet e intenta de nuevo.',
  TIEMPO_AGOTADO: 'La operación tardó demasiado. Intenta de nuevo.',
  RESPUESTA_INVALIDA: MENSAJE_GENERICO,
});

// Lo que faltaba al confirmar (QUEDAN_SIN_AUDITAR): diferencias propuestas y ángulos sin marcar.
export interface Faltantes {
  propuestas: number;
  angulosSinMarca: number;
}

interface Extras {
  faltantes?: Faltantes;
}

export const textoFaltantes = ({ propuestas, angulosSinMarca }: Faltantes): string | null => {
  const partes = [
    propuestas > 0 ? `${propuestas} ${propuestas === 1 ? 'diferencia propuesta' : 'diferencias propuestas'}` : null,
    angulosSinMarca > 0 ? `${angulosSinMarca} ${angulosSinMarca === 1 ? 'ángulo sin marcar' : 'ángulos sin marcar'}` : null,
  ].filter((t): t is string => t !== null);
  return partes.length === 0 ? null : partes.join(' y ');
};

export function mensajeParaCodigo(codigo: unknown, extras: Extras = {}): string {
  if (typeof codigo !== 'string' || !Object.hasOwn(MENSAJES_POR_CODIGO, codigo)) return MENSAJE_GENERICO;
  if (codigo === 'QUEDAN_SIN_AUDITAR' && extras.faltantes) {
    const falta = textoFaltantes(extras.faltantes);
    if (falta !== null) return `Antes de confirmar revisa: ${falta}.`;
  }
  return MENSAJES_POR_CODIGO[codigo] as string;
}

// Error del reporte tal como lo ve la app: mensaje en español, status, code, espera (429) y lo que faltaba al confirmar (409). Vive en el dominio (sin
// dependencias) para poder usarla y probarla sin cargar la capa HTTP.
export class ErrorComparativoApp extends Error {
  constructor(
    mensaje: string,
    readonly code: string,
    readonly status: number | undefined,
    readonly hayRespuesta: boolean,
    readonly esperaSegundos?: number,
    readonly faltantes?: Faltantes,
  ) {
    super(mensaje);
    this.name = 'ErrorComparativoApp';
  }
}
