// HU15 · T33 — Mensajes en español para cada `code` que devuelve el backend del reporte (y tres propios de la app: sin conexión, tiempo agotado y
// respuesta inválida). Una prueba de contrato lee los códigos del backend: si allá se agrega uno y aquí no, falla.

export const MENSAJE_GENERICO = 'No pudimos completar la operación. Intenta de nuevo.';

export const MENSAJES_POR_CODIGO: Readonly<Record<string, string>> = Object.freeze({
  // Acceso
  NO_ENCONTRADO: 'No encontramos este servicio.',
  REPORTE_NO_ENCONTRADO: 'No encontramos este reporte.',
  NOTIFICACION_NO_ENCONTRADA: 'No encontramos esta notificación.',
  PROHIBIDO: 'No tienes permiso para esta operación.',
  // Estado
  ESTADO_SERVICIO_INVALIDO: 'El reporte inicial solo se hace con el servicio en inspección inicial.',
  INSPECCION_SIN_CERRAR: 'Cierra la inspección antes de generar el reporte.',
  REPORTE_GENERANDO: 'El reporte se está generando. Espera un momento.',
  REPORTE_NO_ADMITE_CAMBIOS: 'El reporte ya no admite este cambio. Vuelve a cargarlo.',
  HALLAZGOS_SIN_REVISAR: 'Revisa los hallazgos pendientes antes de enviar.',
  // Entrada
  DISCREPANCIA_SIN_DETALLE: 'Para no aceptar el reporte, indica qué no coincide o escribe un comentario.',
  FOTO_NO_CORRESPONDE: 'La foto no corresponde a este reporte.',
  DATOS_INVALIDOS: 'Revisa los datos e inténtalo de nuevo.',
  // Límites y servicio
  DEMASIADAS_PETICIONES: 'Demasiados intentos. Espera unos segundos.',
  NO_DISPONIBLE: MENSAJE_GENERICO,
  // Propios de la app (no los devuelve el backend)
  SIN_CONEXION: 'Sin conexión. Revisa tu internet e intenta de nuevo.',
  TIEMPO_AGOTADO: 'La operación tardó demasiado. Intenta de nuevo.',
  RESPUESTA_INVALIDA: MENSAJE_GENERICO,
});

interface Extras {
  // Cuántos hallazgos faltan por revisar (HALLAZGOS_SIN_REVISAR).
  pendientes?: unknown;
}

export function mensajeParaCodigo(codigo: unknown, extras: Extras = {}): string {
  if (typeof codigo !== 'string' || !Object.hasOwn(MENSAJES_POR_CODIGO, codigo)) return MENSAJE_GENERICO;
  if (codigo === 'HALLAZGOS_SIN_REVISAR') {
    const n = extras.pendientes;
    if (typeof n === 'number' && Number.isInteger(n) && n > 0) return n === 1 ? 'Revisa el hallazgo pendiente antes de enviar.' : `Revisa los ${n} hallazgos pendientes antes de enviar.`;
  }
  return MENSAJES_POR_CODIGO[codigo] as string;
}

// Error del reporte tal como lo ve la app: mensaje en español, status, code, espera (429) y pendientes (409). Vive en el dominio (sin dependencias)
// para poder usarla y probarla sin cargar la capa HTTP.
export class ErrorReporteApp extends Error {
  constructor(
    mensaje: string,
    readonly code: string,
    readonly status: number | undefined,
    readonly hayRespuesta: boolean,
    readonly esperaSegundos?: number,
    readonly pendientes?: number,
  ) {
    super(mensaje);
    this.name = 'ErrorReporteApp';
  }
}
