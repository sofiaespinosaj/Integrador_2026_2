import { HttpException } from '@nestjs/common';
import { FALLAS_DURAS, type Problema } from '../domain/problemas.js';

// HU13 · T21 — Errores de la inspección. Cuerpo: `{ message, code, ...extra }` con el código estable en `code` (convención del
// proyecto: el frontend lee `data.code`) y el mensaje en español. Nunca un 500 por un fallo conocido de la base (RF-56), y nunca el
// texto crudo de la base en la respuesta.

export const ERRORES_INSPECCION = {
  // Acceso
  NO_ENCONTRADO: { estado: 404, mensaje: 'Servicio no encontrado' },
  PROHIBIDO: { estado: 403, mensaje: 'No tienes permiso para esta operación' },
  // Estado
  ESTADO_SERVICIO_INVALIDO: { estado: 409, mensaje: 'La inspección solo se puede hacer cuando el servicio está en inspección inicial' },
  INSPECCION_CERRADA: { estado: 409, mensaje: 'La inspección ya está cerrada' },
  DEMASIADOS_INTENTOS: { estado: 409, mensaje: 'Llegaste al máximo de tomas para este ángulo' },
  CLAVE_TOMA_NO_VALIDA: { estado: 409, mensaje: 'Esta toma no corresponde a este ángulo' },
  FOTO_NO_VIGENTE: { estado: 409, mensaje: 'Esta foto ya fue reemplazada o descartada' },
  FOTO_YA_CONFIRMADA: { estado: 409, mensaje: 'Esta foto ya está confirmada. Para cambiarla, toma otra' },
  REQUIERE_ACEPTAR_ADVERTENCIAS: { estado: 409, mensaje: 'La foto tiene avisos. Confirma que quieres usarla de todas formas' },
  FALTAN_OBLIGATORIOS: { estado: 409, mensaje: 'Faltan fotos obligatorias' },
  // HU18 — inspección FINAL y excepciones. El mensaje del estado no dice «inicial» (la inicial conserva el suyo).
  ESTADO_SERVICIO_INVALIDO_FINAL: { estado: 409, mensaje: 'La inspección final solo se puede hacer cuando el servicio está en camino de regreso' },
  EXCEPCION_NO_PERMITIDA: { estado: 409, mensaje: 'Este ángulo no admite excepción (no se exige o ya tiene una foto confirmada)' },
  EXCEPCION_YA_REGISTRADA: { estado: 409, mensaje: 'Ya hay una excepción para este ángulo. Retírala antes de registrar otra' },
  TOPE_EXCEPCIONES: { estado: 409, mensaje: 'Llegaste al máximo de excepciones. Toma las fotos que faltan o avisa a administración' },
  FALTAN_ANGULOS: { estado: 409, mensaje: 'Faltan ángulos por fotografiar o justificar' },
  // Entrada
  ANGULO_NO_VALIDO: { estado: 400, mensaje: 'El ángulo no es válido' },
  CLAVE_TOMA_INVALIDA: { estado: 400, mensaje: 'La clave de la toma no es válida' },
  FALTA_ARCHIVO: { estado: 400, mensaje: 'Falta la foto' },
  MOTIVO_NO_VALIDO: { estado: 400, mensaje: 'El motivo no es válido' },
  // Fallas duras de la foto: el texto es el del catálogo de problemas.
  FOTO_NO_ES_JPEG: { estado: 415, mensaje: FALLAS_DURAS.FOTO_NO_ES_JPEG.texto },
  FOTO_MUY_GRANDE: { estado: 413, mensaje: FALLAS_DURAS.FOTO_MUY_GRANDE.texto },
  FOTO_ILEGIBLE: { estado: 422, mensaje: FALLAS_DURAS.FOTO_ILEGIBLE.texto },
  FOTO_FUERA_DE_LIMITES: { estado: 422, mensaje: FALLAS_DURAS.FOTO_FUERA_DE_LIMITES.texto },
  FOTO_GIRADA: { estado: 422, mensaje: FALLAS_DURAS.FOTO_GIRADA.texto },
  FOTO_MUY_PEQUENA: { estado: 422, mensaje: FALLAS_DURAS.FOTO_MUY_PEQUENA.texto },
  // Límites y servicio
  DEMASIADAS_SUBIDAS: { estado: 429, mensaje: 'Estás subiendo fotos muy rápido. Espera unos segundos' },
  ALMACENAMIENTO_NO_DISPONIBLE: { estado: 503, mensaje: 'No pudimos guardar la foto. Intenta de nuevo' },
  NO_DISPONIBLE: { estado: 503, mensaje: 'No pudimos completar la operación. Intenta de nuevo' },
} as const;

export type CodigoErrorInspeccion = keyof typeof ERRORES_INSPECCION;

export class ErrorInspeccion extends HttpException {
  constructor(
    readonly code: CodigoErrorInspeccion,
    extra: Record<string, unknown> = {},
  ) {
    const { estado, mensaje } = ERRORES_INSPECCION[code];
    // El extra va primero para que NO pueda pisar el mensaje ni el código.
    super({ ...extra, message: mensaje, code }, estado);
  }
}

// Una falla dura de la validación de la foto (no se guarda nada) → su error HTTP.
export function fallaDuraAError(falla: Problema): ErrorInspeccion {
  const conocida = Object.hasOwn(ERRORES_INSPECCION, falla.codigo) && Object.hasOwn(FALLAS_DURAS, falla.codigo);
  return new ErrorInspeccion(conocida ? (falla.codigo as CodigoErrorInspeccion) : 'FOTO_ILEGIBLE');
}

// Errores de la base (PostgREST/Postgres) → ErrorInspeccion. Los SQLSTATE H13xx los lanzan las funciones hu13_* de la migración B.
// Todo lo que no se reconoce es un 503 genérico: ni 500 ni el texto crudo de la base.
export function traducirErrorBase(error: unknown): ErrorInspeccion {
  if (error instanceof ErrorInspeccion) return error;
  const e = (typeof error === 'object' && error !== null ? error : {}) as { code?: unknown; message?: unknown; details?: unknown; hint?: unknown };
  const sqlstate = typeof e.code === 'string' ? e.code : '';
  const texto = `${typeof e.message === 'string' ? e.message : ''} ${typeof e.details === 'string' ? e.details : ''}`;

  switch (sqlstate) {
    case 'H1301':
      return new ErrorInspeccion('INSPECCION_CERRADA');
    case 'H1302':
      return new ErrorInspeccion('DEMASIADOS_INTENTOS');
    case 'H1303':
      return new ErrorInspeccion('CLAVE_TOMA_NO_VALIDA');
    // HU18 (funciones hu18_* y triggers de la migración A). H1810 (operación no permitida sobre una excepción) cae en el 503 genérico.
    case 'H1802':
    case 'H1809':
      return new ErrorInspeccion('INSPECCION_CERRADA');
    case 'H1803':
    case 'H1804':
      return new ErrorInspeccion('EXCEPCION_NO_PERMITIDA');
    case 'H1805': {
      // La base informa el tope en `hint`; si no es un entero positivo no se inventa.
      const hint = typeof e.hint === 'string' ? e.hint : '';
      return new ErrorInspeccion('TOPE_EXCEPCIONES', /^\d+$/.test(hint) && Number(hint) > 0 ? { max: Number(hint) } : {});
    }
    case 'H1806':
      return new ErrorInspeccion('NO_ENCONTRADO');
    case 'H1807':
      return new ErrorInspeccion('MOTIVO_NO_VALIDO');
    case 'H1808':
      return new ErrorInspeccion('EXCEPCION_YA_REGISTRADA');
    case '23514': // un CHECK de la base; solo el del motivo de la excepción tiene respuesta propia
      return texto.includes('inspeccion_excepciones_motivo_check') ? new ErrorInspeccion('MOTIVO_NO_VALIDO') : new ErrorInspeccion('NO_DISPONIBLE');
    case 'P0002':
      return new ErrorInspeccion('NO_ENCONTRADO');
    case '22P02': // un identificador que no es un UUID
      return new ErrorInspeccion('NO_ENCONTRADO');
    case 'P0001': // los triggers de la migración B rechazan con este código; solo el cierre tiene respuesta propia
      return texto.includes('está cerrada') ? new ErrorInspeccion('INSPECCION_CERRADA') : new ErrorInspeccion('NO_DISPONIBLE');
    case '23505':
      if (texto.includes('clave_toma')) return new ErrorInspeccion('CLAVE_TOMA_NO_VALIDA');
      if (texto.includes('inspeccion_excepciones_activa_uq')) return new ErrorInspeccion('EXCEPCION_YA_REGISTRADA');
      if (texto.includes('inspeccion_fotos_vigente_uq') || texto.includes('inspeccion_fotos_intento_uq')) return new ErrorInspeccion('FOTO_NO_VIGENTE');
      return new ErrorInspeccion('NO_DISPONIBLE');
    default:
      return new ErrorInspeccion('NO_DISPONIBLE');
  }
}
