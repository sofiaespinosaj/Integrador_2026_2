import { HttpException } from '@nestjs/common';

// HU19 · T28/T29 — Errores del reporte comparativo. Cuerpo: `{ message, code, ...extra }` con el código estable en `code` (convención del proyecto: el
// frontend lee `data.code`) y el mensaje en español. Regla única de códigos HTTP (requirements §7):
//   · ajeno o inexistente → 404 (se comprueba primero y NO revela nada: mismo cuerpo para el conductor ajeno y el servicio que no existe);
//   · rol equivocado sobre su propio servicio → 403;
//   · rol correcto en el estado equivocado → 409;
//   · datos inválidos → 400.
// Nunca un 500 por un fallo conocido de la base y nunca el texto crudo de la base en la respuesta.

export const ERRORES_COMPARATIVO = {
  // Acceso
  NO_ENCONTRADO: { estado: 404, mensaje: 'No encontramos este servicio' },
  REPORTE_NO_ENCONTRADO: { estado: 404, mensaje: 'No encontramos este reporte' },
  PROHIBIDO: { estado: 403, mensaje: 'No tienes permiso para esta operación' },
  // Estado
  ESTADO_SERVICIO_INVALIDO: { estado: 409, mensaje: 'El reporte comparativo solo se hace con el servicio en camino de regreso' },
  SIN_COMPARACION: { estado: 409, mensaje: 'Sin comparación: este servicio no tiene la inspección final cerrada' },
  REPORTE_GENERANDO: { estado: 409, mensaje: 'El reporte se está generando. Espera un momento' },
  REPORTE_NO_ADMITE_CAMBIOS: { estado: 409, mensaje: 'El reporte ya no admite este cambio' },
  QUEDAN_SIN_AUDITAR: { estado: 409, mensaje: 'Revisa las diferencias propuestas y marca todos los ángulos antes de confirmar' },
  REPORTE_NO_PENDIENTE: { estado: 409, mensaje: 'El reporte no está pendiente de tu respuesta' },
  DECISION_YA_REGISTRADA: { estado: 409, mensaje: 'Ya registraste una respuesta distinta para este reporte' },
  REPORTE_NO_VALIDADO: { estado: 409, mensaje: 'Falta que el cliente valide el reporte comparativo o que el administrador lo resuelva' },
  // Entrada
  ANGULO_NO_CORRESPONDE: { estado: 400, mensaje: 'El ángulo, la foto o el hallazgo no corresponden a este reporte' },
  DESACUERDO_SIN_COMENTARIO: { estado: 400, mensaje: 'Para no estar de acuerdo, escribe un comentario' },
  MOTIVO_CORTO: { estado: 400, mensaje: 'El motivo debe tener al menos 10 caracteres' },
  DATOS_INVALIDOS: { estado: 400, mensaje: 'Los datos enviados no son válidos' },
  // Límites y servicio
  DEMASIADAS_PETICIONES: { estado: 429, mensaje: 'Demasiados intentos. Espera unos segundos' },
  NO_DISPONIBLE: { estado: 503, mensaje: 'No pudimos completar la operación. Intenta de nuevo' },
} as const;

export type CodigoErrorComparativo = keyof typeof ERRORES_COMPARATIVO;

export class ErrorComparativo extends HttpException {
  constructor(
    readonly code: CodigoErrorComparativo,
    extra: Record<string, unknown> = {},
  ) {
    const { estado, mensaje } = ERRORES_COMPARATIVO[code];
    // El extra va primero para que NO pueda pisar el mensaje ni el código.
    super({ ...extra, message: mensaje, code }, estado);
  }
}

const ANGULO = /^[a-z_]{1,50}$/;

// El hint de H1905 es un JSON {"propuestas": n, "angulos_sin_marca": [...]}: se lee con cuidado y solo se devuelven números y ángulos válidos.
function detalleDeH1905(hint: unknown): Record<string, unknown> {
  if (typeof hint !== 'string') return {};
  try {
    const bruto: unknown = JSON.parse(hint);
    if (typeof bruto !== 'object' || bruto === null) return {};
    const { propuestas, angulos_sin_marca: angulos } = bruto as { propuestas?: unknown; angulos_sin_marca?: unknown };
    return {
      propuestas: typeof propuestas === 'number' && Number.isInteger(propuestas) && propuestas >= 0 ? propuestas : 0,
      angulosSinMarca: Array.isArray(angulos) ? angulos.filter((a): a is string => typeof a === 'string' && ANGULO.test(a)).slice(0, 30) : [],
    };
  } catch {
    return {};
  }
}

// Errores de la base (PostgREST/Postgres) → ErrorComparativo. Los SQLSTATE H19xx los lanzan las funciones y triggers hu19_* y ES426 el motor de estados.
// Todo lo que no se reconoce es un 503 genérico: ni 500 ni el texto crudo de la base (puede traer ids, rutas o SQL).
export function traducirErrorBase(error: unknown): ErrorComparativo {
  if (error instanceof ErrorComparativo) return error;
  const e = (typeof error === 'object' && error !== null ? error : {}) as { code?: unknown; hint?: unknown };
  const sqlstate = typeof e.code === 'string' ? e.code : '';

  switch (sqlstate) {
    case 'H1901': // identidad o valor de la IA que no cambian
    case 'H1902': // reporte definitivo, borrado o vaciado
    case 'H1903': // estado o transición no permitidos
    case 'H1904': // cambio no permitido en ángulo o diferencia
      return new ErrorComparativo('REPORTE_NO_ADMITE_CAMBIOS');
    case 'H1905':
      return new ErrorComparativo('QUEDAN_SIN_AUDITAR', detalleDeH1905(e.hint));
    case 'H1906': // la función de la migración D lleva en el hint qué falta: «comentario» o «motivo»
      return new ErrorComparativo(e.hint === 'comentario' ? 'DESACUERDO_SIN_COMENTARIO' : 'MOTIVO_CORTO');
    case 'H1907': // el servicio no está en camino de regreso (la falta de final cerrada NO es un error: la función devuelve «sin comparación»)
      return new ErrorComparativo('ESTADO_SERVICIO_INVALIDO');
    case 'H1908': // reporte, diferencia o servicio inexistente, o el usuario no es el del servicio (mismo código para no revelar que existe)
    case '22P02': // un identificador que no es un UUID
      return new ErrorComparativo('REPORTE_NO_ENCONTRADO');
    case 'H1909':
      return new ErrorComparativo('ANGULO_NO_CORRESPONDE');
    case 'H1910':
      return new ErrorComparativo('DECISION_YA_REGISTRADA');
    case 'ES426':
      return new ErrorComparativo('REPORTE_NO_VALIDADO');
    case '23514': // CHECK (tipo, largos)
    case '23503': // clave foránea
      return new ErrorComparativo('DATOS_INVALIDOS');
    default:
      return new ErrorComparativo('NO_DISPONIBLE');
  }
}
