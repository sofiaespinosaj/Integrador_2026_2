import { LIMITES_INSPECCION } from './umbrales-calidad.js';

// HU13 · T15 — Reglas PURAS de la captura (sin base ni red): quién y cuándo puede capturar, qué se puede hacer con una toma según
// su estado, y cuándo se puede cerrar la inspección (RF-06, RF-07, RF-21 a RF-26). Los casos de uso las aplican con los datos que
// leen; los triggers de la migración B son la última palabra en la base y aquí se reflejan para responder con un mensaje claro
// ANTES de llegar a ella.

export const ESTADO_SERVICIO_CAPTURA = 'inspeccion_inicial';

export type EstadoInspeccion = 'en_curso' | 'cerrada';

export const ESTADOS_TOMA = ['subida', 'confirmada', 'reemplazada', 'descartada'] as const;
export type EstadoToma = (typeof ESTADOS_TOMA)[number];

export type CodigoRegla =
  | 'ESTADO_SERVICIO_INVALIDO'
  | 'INSPECCION_CERRADA'
  | 'DEMASIADOS_INTENTOS'
  | 'FOTO_NO_VIGENTE'
  | 'FOTO_YA_CONFIRMADA'
  | 'REQUIERE_ACEPTAR_ADVERTENCIAS';

export type Decision = { permitido: true } | { permitido: false; codigo: CodigoRegla };
const OK: Decision = { permitido: true };
const NO = (codigo: CodigoRegla): Decision => ({ permitido: false, codigo });

// --- Quién -------------------------------------------------------------------------------------------------------------
// Resultado de comprobar a un actor contra un servicio:
//  · 'NO_ENCONTRADO': conductor que no es el asignado, o servicio inexistente → 404 con el MISMO cuerpo (no revela si existe);
//  · 'PROHIBIDO': rol sin permiso (cliente, admin que escribe, cualquier otro) → 403;
//  · 'ok'.
export type ResultadoAcceso = 'ok' | 'NO_ENCONTRADO' | 'PROHIBIDO';

export function autorizarAcceso(
  actor: { rol: string; userId: string },
  servicio: { conductorUserId: string | null } | null,
  escritura: boolean,
): ResultadoAcceso {
  if (actor.rol === 'admin') {
    if (escritura) return 'PROHIBIDO'; // el admin solo lee (RLS y backend)
    return servicio === null ? 'NO_ENCONTRADO' : 'ok';
  }
  if (actor.rol === 'conductor') {
    if (servicio === null || !actor.userId || servicio.conductorUserId === null || servicio.conductorUserId !== actor.userId) {
      return 'NO_ENCONTRADO';
    }
    return 'ok';
  }
  return 'PROHIBIDO'; // cliente y cualquier rol desconocido: falla cerrado
}

// --- Cuándo ------------------------------------------------------------------------------------------------------------
// `estadoInspeccion` null = la inspección todavía no se abrió (se abre al vuelo al subir la primera foto).
// HU18: `estadoRequerido` es el estado del servicio en el que se captura; por defecto el de la inspección inicial (sin cambios).
export function puedeCapturar(
  estadoServicio: string,
  estadoInspeccion: EstadoInspeccion | null,
  estadoRequerido: string = ESTADO_SERVICIO_CAPTURA,
): Decision {
  if (estadoServicio !== estadoRequerido) return NO('ESTADO_SERVICIO_INVALIDO');
  if (estadoInspeccion === 'cerrada') return NO('INSPECCION_CERRADA');
  return OK;
}

// `intentosUsados` = tomas ya registradas para ese ángulo (vigentes o no). La toma número max + 1 no se admite. La base lo vuelve
// a validar DENTRO de hu13_registrar_toma (con la inspección bloqueada); esta es la respuesta temprana.
export function puedeSubirToma(
  estadoServicio: string,
  estadoInspeccion: EstadoInspeccion | null,
  intentosUsados: number,
  maxIntentos: number = LIMITES_INSPECCION.maxIntentosPorAngulo,
  estadoRequerido: string = ESTADO_SERVICIO_CAPTURA,
): Decision {
  if (!Number.isInteger(intentosUsados) || intentosUsados < 0) throw new Error('intentosUsados no es válido');
  const captura = puedeCapturar(estadoServicio, estadoInspeccion, estadoRequerido);
  if (!captura.permitido) return captura;
  if (intentosUsados >= maxIntentos) return NO('DEMASIADOS_INTENTOS');
  return OK;
}

// --- Qué se puede hacer con una toma -----------------------------------------------------------------------------------
// Mismas transiciones que el trigger hu13_foto_antes_update de la migración B.
const TRANSICIONES: Record<EstadoToma, readonly EstadoToma[]> = {
  subida: ['confirmada', 'descartada', 'reemplazada'],
  confirmada: ['reemplazada'],
  reemplazada: [],
  descartada: [],
};

export function esTransicionValida(desde: EstadoToma, hacia: EstadoToma): boolean {
  return Object.hasOwn(TRANSICIONES, desde) && TRANSICIONES[desde].includes(hacia);
}

export function tieneAdvertencias(foto: { aceptable: boolean | null; problemas: readonly unknown[] }): boolean {
  return foto.aceptable === false || foto.problemas.length > 0;
}

export type DecisionConfirmar = Decision | { permitido: true; idempotente: true };

export function decidirConfirmar(
  foto: { estado: EstadoToma; aceptable: boolean | null; problemas: readonly unknown[] },
  aceptoAdvertencias: boolean,
  estadoServicio: string,
  estadoInspeccion: EstadoInspeccion,
  estadoRequerido: string = ESTADO_SERVICIO_CAPTURA,
): DecisionConfirmar {
  if (foto.estado === 'confirmada') return { permitido: true, idempotente: true }; // confirmar lo ya confirmado: 200, sin cambios
  if (foto.estado !== 'subida') return NO('FOTO_NO_VIGENTE');
  const captura = puedeCapturar(estadoServicio, estadoInspeccion, estadoRequerido);
  if (!captura.permitido) return captura;
  if (tieneAdvertencias(foto) && !aceptoAdvertencias) return NO('REQUIERE_ACEPTAR_ADVERTENCIAS');
  return OK;
}

export function decidirDescartar(
  foto: { estado: EstadoToma },
  estadoServicio: string,
  estadoInspeccion: EstadoInspeccion,
  estadoRequerido: string = ESTADO_SERVICIO_CAPTURA,
): Decision {
  if (foto.estado === 'reemplazada' || foto.estado === 'descartada') return NO('FOTO_NO_VIGENTE');
  if (foto.estado === 'confirmada') return NO('FOTO_YA_CONFIRMADA'); // una toma confirmada solo se reemplaza con otra toma
  return puedeCapturar(estadoServicio, estadoInspeccion, estadoRequerido);
}

// --- Cierre y avance ---------------------------------------------------------------------------------------------------
// `confirmados` = ángulos con una toma vigente confirmada. Los que faltan salen en el orden de `obligatorios` (la plantilla).
export function evaluarCierre(obligatorios: readonly string[], confirmados: readonly string[]): { puedeCerrar: boolean; faltan: string[] } {
  const hechos = new Set(confirmados);
  const faltan = obligatorios.filter((angulo) => !hechos.has(angulo));
  return { puedeCerrar: faltan.length === 0, faltan };
}

export type EstadoAvance = 'pendiente' | 'tomada' | 'confirmada' | 'con_advertencia';

// Lo que muestra la lista de ángulos. `vigente` es la toma vigente del ángulo (subida o confirmada); si la que llega no es
// vigente (reemplazada o descartada), el ángulo se muestra como pendiente.
export function estadoDeAvance(vigente: { estado: EstadoToma; conAdvertencias: boolean } | undefined): EstadoAvance {
  if (!vigente) return 'pendiente';
  if (vigente.estado === 'subida') return 'tomada';
  if (vigente.estado === 'confirmada') return vigente.conAdvertencias ? 'con_advertencia' : 'confirmada';
  return 'pendiente';
}
