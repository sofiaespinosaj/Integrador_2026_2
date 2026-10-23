import { LIMITES_EXCEPCIONES, MOTIVOS_EXCEPCION } from '../domain/excepciones.js';
import { PLANTILLA_ANGULOS } from '../domain/plantilla-angulos.js';
import type { ExcepcionRegistro, HitosFinal, InspeccionRegistro, TomaRegistro } from './inspecciones.repositorio.js';
import { construirVista, type VistaAngulo, type VistaInspeccion } from './vista-inspeccion.js';

// HU18 · RH18-32, RH18-34, RH18-48, RH18-89 — Lo que recibe la app de la inspección FINAL: la plantilla con el avance de cada ángulo
// (la misma vista de la inicial) más qué ángulos se EXIGEN, las excepciones y el conteo EFECTIVO del tope. NUNCA incluye la ruta del
// objeto en Storage, la clave de la toma ni quién registró cada excepción. Los datos que faltan van como `null`.
//
// Exigido (D5, D17): las obligatorias siempre; los opcionales solo si el servicio tiene una foto inicial confirmada de ese ángulo.
// Excepción EFECTIVA (D15): la activa de un ángulo que NO tiene una toma confirmada. Es el mismo criterio de las funciones hu18_* de la base.

export interface VistaAnguloFinal extends VistaAngulo {
  exigido: boolean;
  tieneFotoInicial: boolean;
  excepcion: { id: string; motivo: string } | null;
}

export interface VistaHitosFinal {
  enCaminoRegresoAt: string | null;
  cerradaAt: string | null;
  // Segundos entre la entrada a en_camino_regreso y el cierre de la final; null si falta una hora o no cuadran.
  segundos: number | null;
}

export interface VistaInspeccionFinal extends Omit<VistaInspeccion, 'angulos'> {
  angulos: VistaAnguloFinal[];
  // Excepciones activas EFECTIVAS (las que cuentan para el tope).
  excepcionesActivas: number;
  maxExcepciones: number;
  // Catálogo del servidor: la app no copia los motivos (como no copia la plantilla).
  motivos: Array<{ codigo: string; texto: string }>;
  // Solo para el administrador (riesgo aceptado D19).
  hitos?: VistaHitosFinal;
}

export interface EntradaVistaFinal {
  servicioId: string;
  inspeccion: InspeccionRegistro | null;
  tomas: readonly TomaRegistro[];
  excepciones: readonly ExcepcionRegistro[];
  // Ángulos con una toma confirmada en la inspección inicial CERRADA del servicio (vacío si no hay inicial cerrada).
  angulosConBaseInicial: readonly string[];
  hitos?: HitosFinal;
}

function segundosEntre(desde: string | null, hasta: string | null): number | null {
  if (desde === null || hasta === null) return null;
  const a = Date.parse(desde);
  const b = Date.parse(hasta);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return Math.round((b - a) / 1000);
}

export function construirVistaFinal(entrada: EntradaVistaFinal): VistaInspeccionFinal {
  const { servicioId, inspeccion, tomas, excepciones, angulosConBaseInicial } = entrada;
  const base = construirVista(servicioId, inspeccion, tomas);
  const conBase = new Set(angulosConBaseInicial);
  const confirmados = new Set(tomas.filter((t) => t.estado === 'confirmada').map((t) => t.angulo));
  // Una sola excepción activa por ángulo (índice único de la base); solo cuenta si el ángulo no terminó con toma confirmada.
  const efectivas = new Map(excepciones.filter((e) => e.estado === 'activa' && !confirmados.has(e.angulo)).map((e) => [e.angulo, e]));

  const orden = new Map(PLANTILLA_ANGULOS.map((a) => [a.id, a.obligatorio]));
  const angulos: VistaAnguloFinal[] = base.angulos.map((a) => {
    const e = efectivas.get(a.id);
    return {
      ...a,
      exigido: orden.get(a.id) === true || conBase.has(a.id),
      tieneFotoInicial: conBase.has(a.id),
      excepcion: e ? { id: e.id, motivo: e.motivo } : null,
    };
  });

  const faltan = angulos.filter((a) => a.exigido && !confirmados.has(a.id) && !efectivas.has(a.id)).map((a) => a.id);
  const cerrada = inspeccion?.estado === 'cerrada';
  const dentroDelTope = efectivas.size <= LIMITES_EXCEPCIONES.maxActivas;

  const vista: VistaInspeccionFinal = {
    servicioId,
    iniciada: inspeccion !== null,
    cerrada,
    version: base.version,
    angulos,
    puedeCerrar: inspeccion !== null && !cerrada && faltan.length === 0 && dentroDelTope,
    faltan,
    excepcionesActivas: efectivas.size,
    maxExcepciones: LIMITES_EXCEPCIONES.maxActivas,
    motivos: MOTIVOS_EXCEPCION.map((m) => ({ codigo: m.codigo, texto: m.texto })),
  };
  if (entrada.hitos) {
    vista.hitos = {
      enCaminoRegresoAt: entrada.hitos.enCaminoRegresoAt,
      cerradaAt: entrada.hitos.cerradaAt,
      segundos: segundosEntre(entrada.hitos.enCaminoRegresoAt, entrada.hitos.cerradaAt),
    };
  }
  return vista;
}
