// HU13 · T41 — Mensajes en español para cada `code` que devuelve el backend en la inspección (y dos propios de la app: sin conexión
// y tiempo agotado). Una prueba de contrato lee los códigos del backend: si allá se agrega uno y aquí no, falla.

export const MENSAJE_GENERICO = 'No pudimos completar la operación. Intenta de nuevo.';

export const MENSAJES_POR_CODIGO: Readonly<Record<string, string>> = Object.freeze({
  // Acceso
  NO_ENCONTRADO: 'No encontramos este servicio.',
  PROHIBIDO: 'No tienes permiso para esta operación.',
  // Estado
  ESTADO_SERVICIO_INVALIDO: 'La inspección solo se puede hacer cuando el servicio está en inspección inicial.',
  INSPECCION_CERRADA: 'La inspección ya está cerrada. No se pueden cambiar sus fotos.',
  DEMASIADOS_INTENTOS: 'Llegaste al máximo de tomas para este ángulo.',
  CLAVE_TOMA_NO_VALIDA: 'Esta toma no corresponde a este ángulo. Toma la foto de nuevo.',
  FOTO_NO_VIGENTE: 'Esta foto ya fue reemplazada o descartada. Revisa la lista de ángulos.',
  FOTO_YA_CONFIRMADA: 'Esta foto ya está confirmada. Para cambiarla, toma otra foto del mismo ángulo.',
  REQUIERE_ACEPTAR_ADVERTENCIAS: 'La foto tiene avisos. Confirma que quieres usarla de todas formas.',
  FALTAN_OBLIGATORIOS: 'Faltan fotos obligatorias por confirmar.',
  // HU18 — inspección final y excepciones
  ESTADO_SERVICIO_INVALIDO_FINAL: 'La inspección final solo se puede hacer cuando el servicio está en camino de regreso.',
  EXCEPCION_NO_PERMITIDA: 'Este ángulo no admite excepción: no se exige o ya tiene una foto confirmada.',
  EXCEPCION_YA_REGISTRADA: 'Este ángulo ya tiene una excepción. Retírala antes de registrar otra.',
  TOPE_EXCEPCIONES: 'Llegaste al máximo de excepciones. Toma las fotos que faltan o avisa a administración.',
  FALTAN_ANGULOS: 'Faltan ángulos por fotografiar o justificar.',
  // Entrada
  ANGULO_NO_VALIDO: 'El ángulo no es válido. Vuelve a la lista e inténtalo de nuevo.',
  CLAVE_TOMA_INVALIDA: 'No pudimos identificar la toma. Vuelve a tomarla.',
  FALTA_ARCHIVO: 'No se encontró la foto. Vuelve a tomarla.',
  MOTIVO_NO_VALIDO: 'El motivo no es válido. Elige uno de la lista.',
  // Fallas duras de la foto: no se guardó nada
  FOTO_NO_ES_JPEG: 'El archivo no es una foto válida. Vuelve a tomarla.',
  FOTO_MUY_GRANDE: 'La foto pesa demasiado. Vuelve a tomarla.',
  FOTO_ILEGIBLE: 'No pudimos leer la foto. Vuelve a tomarla.',
  FOTO_FUERA_DE_LIMITES: 'La foto es demasiado grande en píxeles. Vuelve a tomarla.',
  FOTO_GIRADA: 'La foto llegó girada. Vuelve a tomarla.',
  FOTO_MUY_PEQUENA: 'La foto es muy pequeña. Vuelve a tomarla.',
  // Límites y servicio
  DEMASIADAS_SUBIDAS: 'Estás subiendo fotos muy rápido.',
  ALMACENAMIENTO_NO_DISPONIBLE: 'No pudimos guardar la foto. Intenta de nuevo.',
  NO_DISPONIBLE: MENSAJE_GENERICO,
  // Propios de la app (no los devuelve el backend)
  SIN_CONEXION: 'Sin conexión. Revisa tu internet e intenta de nuevo; tu foto sigue guardada en el celular.',
  TIEMPO_AGOTADO: 'La subida tardó demasiado. Intenta de nuevo; tu foto sigue guardada en el celular.',
});

export function mensajeParaCodigo(codigo: unknown): string {
  return typeof codigo === 'string' && Object.hasOwn(MENSAJES_POR_CODIGO, codigo) ? MENSAJES_POR_CODIGO[codigo] : MENSAJE_GENERICO;
}

// Error de la inspección tal como lo ve la app: mensaje en español, status, code, espera (429) y faltantes (409). Vive en el dominio
// (sin dependencias) para poder usarla y probarla sin cargar la capa HTTP.
export class ErrorInspeccionApp extends Error {
  constructor(
    mensaje: string,
    readonly code: string,
    readonly status: number | undefined,
    readonly hayRespuesta: boolean,
    readonly esperaSegundos?: number,
    readonly faltan?: string[],
  ) {
    super(mensaje);
    this.name = 'ErrorInspeccionApp';
  }
}
