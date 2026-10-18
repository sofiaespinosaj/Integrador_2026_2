import { HttpException } from '@nestjs/common';

// HU15 · T08 — Errores del reporte de estado inicial. Cuerpo: `{ message, code, ...extra }` con el código estable en `code` (convención del
// proyecto: el frontend lee `data.code`) y el mensaje en español. Regla única de códigos HTTP (requirements, tabla de acceso):
//   · ajeno o inexistente → 404 (se comprueba primero y no revela nada);
//   · rol equivocado sobre su propio servicio → 403;
//   · rol correcto en el estado equivocado → 409;
//   · datos inválidos → 400.
// Nunca un 500 por un fallo conocido de la base y nunca el texto crudo de la base en la respuesta.

export const ERRORES_REPORTE = {
  // Acceso
  NO_ENCONTRADO: { estado: 404, mensaje: 'No encontramos este servicio' },
  REPORTE_NO_ENCONTRADO: { estado: 404, mensaje: 'No encontramos este reporte' },
  NOTIFICACION_NO_ENCONTRADA: { estado: 404, mensaje: 'No encontramos esta notificación' },
  PROHIBIDO: { estado: 403, mensaje: 'No tienes permiso para esta operación' },
  // Estado
  ESTADO_SERVICIO_INVALIDO: { estado: 409, mensaje: 'El reporte inicial solo se hace con el servicio en inspección inicial' },
  INSPECCION_SIN_CERRAR: { estado: 409, mensaje: 'Cierra la inspección antes de generar el reporte' },
  REPORTE_GENERANDO: { estado: 409, mensaje: 'El reporte se está generando. Espera un momento' },
  REPORTE_NO_ADMITE_CAMBIOS: { estado: 409, mensaje: 'El reporte ya no admite este cambio' },
  HALLAZGOS_SIN_REVISAR: { estado: 409, mensaje: 'Revisa los hallazgos pendientes antes de enviar' },
  // Entrada
  DISCREPANCIA_SIN_DETALLE: { estado: 400, mensaje: 'Para no aceptar el reporte, indica qué no coincide o escribe un comentario' },
  FOTO_NO_CORRESPONDE: { estado: 400, mensaje: 'La foto no corresponde a este reporte' },
  DATOS_INVALIDOS: { estado: 400, mensaje: 'Los datos enviados no son válidos' },
  // Límites y servicio
  DEMASIADAS_PETICIONES: { estado: 429, mensaje: 'Demasiados intentos. Espera unos segundos' },
  NO_DISPONIBLE: { estado: 503, mensaje: 'No pudimos completar la operación. Intenta de nuevo' },
} as const;

export type CodigoErrorReporte = keyof typeof ERRORES_REPORTE;

export class ErrorReporte extends HttpException {
  constructor(
    readonly code: CodigoErrorReporte,
    extra: Record<string, unknown> = {},
  ) {
    const { estado, mensaje } = ERRORES_REPORTE[code];
    // El extra va primero para que NO pueda pisar el mensaje ni el código.
    super({ ...extra, message: mensaje, code }, estado);
  }
}

// Errores de la base (PostgREST/Postgres) → ErrorReporte. Los SQLSTATE H15xx los lanzan las funciones y triggers hu15_* de la migración B.
// Todo lo que no se reconoce es un 503 genérico: ni 500 ni el texto crudo de la base (puede traer ids, rutas o SQL).
export function traducirErrorBase(error: unknown): ErrorReporte {
  if (error instanceof ErrorReporte) return error;
  const e = (typeof error === 'object' && error !== null ? error : {}) as { code?: unknown; hint?: unknown };
  const sqlstate = typeof e.code === 'string' ? e.code : '';

  switch (sqlstate) {
    case 'H1507':
      return new ErrorReporte('INSPECCION_SIN_CERRAR');
    case 'H1501': // identidad o comentario que no se edita
    case 'H1502': // reporte definitivo
    case 'H1503': // estado no permitido
    case 'H1504': // hallazgo fuera de estado
      return new ErrorReporte('REPORTE_NO_ADMITE_CAMBIOS');
    case 'H1505':
      return new ErrorReporte('DISCREPANCIA_SIN_DETALLE');
    case 'H1506': {
      const pendientes = typeof e.hint === 'string' && /^\d+$/.test(e.hint) ? Number(e.hint) : null;
      return new ErrorReporte('HALLAZGOS_SIN_REVISAR', pendientes === null ? {} : { pendientes });
    }
    case 'H1508': // reporte inexistente, o el usuario no es el del servicio (mismo código para no revelar que existe)
    case '22P02': // un identificador que no es un UUID
      return new ErrorReporte('REPORTE_NO_ENCONTRADO');
    case 'H1509':
      return new ErrorReporte('FOTO_NO_CORRESPONDE');
    case '23514': // CHECK (tipo, zona, confianza, largos)
    case '23503': // clave foránea
      return new ErrorReporte('DATOS_INVALIDOS');
    default:
      return new ErrorReporte('NO_DISPONIBLE');
  }
}
