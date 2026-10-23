import type { EstadoInspeccion, EstadoToma } from '../domain/reglas-captura.js';
import type { TipoInspeccion } from '../domain/tipo-inspeccion.js';

// HU13 · T21 — Puerto del repositorio de inspecciones (la implementación con Supabase y la llave de servicio llega en T27).
// Contrato: los métodos lanzan ErrorInspeccion ya traducido (nunca el error crudo de la base). Todo el acceso es por el backend
// con la llave de servicio: la app no toca estas tablas.

// Lo mínimo del servicio que hace falta para decidir si se puede capturar. `conductorUserId` es el user id (auth) del conductor
// asignado, o null si no hay conductor.
export interface ServicioParaInspeccion {
  id: string;
  estado: string;
  conductorUserId: string | null;
}

export interface InspeccionRegistro {
  id: string;
  servicioId: string;
  estado: EstadoInspeccion;
  versionPlantilla: number | null;
}

export interface ProblemaGuardado {
  codigo: string;
  texto: string;
}

export interface TomaRegistro {
  id: string;
  inspeccionId: string;
  angulo: string;
  intento: number;
  estado: EstadoToma;
  // Ruta privada del objeto en el bucket: NUNCA sale hacia la app.
  ruta: string;
  aceptable: boolean | null;
  problemas: ProblemaGuardado[];
  conAdvertencias: boolean;
  claveToma: string | null;
}

export interface EntradaRegistrarToma {
  inspeccionId: string;
  angulo: string;
  claveToma: string;
  ruta: string;
  metricas: Record<string, unknown> | null;
  aceptable: boolean;
  problemas: ProblemaGuardado[];
  // Tope de tomas por ángulo; la base lo valida dentro de hu13_registrar_toma (H1302).
  maxIntentos: number;
}

export interface ResultadoCierre {
  cerrada: boolean;
  // Si no se pudo cerrar: los obligatorios que faltan, en el orden de la plantilla.
  faltan: string[];
  // true si la inspección ya estaba cerrada (reintento).
  repetida: boolean;
}

// HU18 — Excepciones de la inspección final (motivo de lista cerrada, nunca se borran: activa|retirada).
export interface ExcepcionRegistro {
  id: string;
  inspeccionId: string;
  angulo: string;
  motivo: string;
  estado: 'activa' | 'retirada';
}

export interface EntradaRegistrarExcepcion {
  inspeccionId: string;
  angulo: string;
  motivo: string;
  actorUserId: string;
  // Las listas de la plantilla v1 (viven en el backend); la base calcula qué ángulos opcionales se exigen.
  obligatorios: readonly string[];
  opcionales: readonly string[];
  // Tope de excepciones activas «efectivas»; la base lo valida dentro de hu18_registrar_excepcion (H1805).
  maxActivas: number;
}

export interface EntradaCerrarInspeccionFinal {
  inspeccionId: string;
  actorUserId: string;
  obligatorios: readonly string[];
  opcionales: readonly string[];
  version: number;
  maxActivas: number;
}

export interface ResultadoCierreFinal extends ResultadoCierre {
  // Excepciones activas con las que quedó cerrada (0 si no cerró o ya estaba cerrada).
  excepciones: number;
}

// Horas del servidor para el administrador (riesgo aceptado D19): entrada a en_camino_regreso y cierre de la final.
export interface HitosFinal {
  enCaminoRegresoAt: string | null;
  cerradaAt: string | null;
}

export abstract class InspeccionesRepositorio {
  abstract obtenerServicio(servicioId: string): Promise<ServicioParaInspeccion | null>;
  // Inspección del `tipo` (por defecto `inicial`) del servicio, o null si todavía no se abrió.
  abstract obtenerInspeccion(servicioId: string, tipo?: TipoInspeccion): Promise<InspeccionRegistro | null>;
  // Crea la cabecera si no existe (idempotente por servicio + tipo; tipo por defecto `inicial`).
  abstract abrirInspeccion(servicioId: string, tipo?: TipoInspeccion): Promise<InspeccionRegistro>;
  // Todas las tomas de la inspección (de todos los estados), de la más antigua a la más nueva.
  abstract listarTomas(inspeccionId: string): Promise<TomaRegistro[]>;
  abstract obtenerToma(tomaId: string): Promise<TomaRegistro | null>;
  abstract buscarTomaPorClave(claveToma: string): Promise<TomaRegistro | null>;
  // hu13_registrar_toma: idempotente por clave; marca como reemplazada la toma vigente del ángulo.
  abstract registrarToma(entrada: EntradaRegistrarToma): Promise<{ repetida: boolean; toma: TomaRegistro }>;
  // La hora de la confirmación la pone la base.
  abstract confirmarToma(tomaId: string, userId: string, conAdvertencias: boolean): Promise<TomaRegistro>;
  abstract descartarToma(tomaId: string): Promise<TomaRegistro>;
  // hu13_cerrar_inspeccion: exige los obligatorios confirmados; la hora y el actor del cierre los pone la base.
  abstract cerrarInspeccion(inspeccionId: string, userId: string, obligatorios: readonly string[], version: number): Promise<ResultadoCierre>;

  // ---- HU18: inspección FINAL ----
  // Excepciones de la inspección (activas y retiradas), de la más antigua a la más nueva.
  abstract listarExcepciones(inspeccionId: string): Promise<ExcepcionRegistro[]>;
  // Ángulos con una toma `confirmada` en la inspección INICIAL CERRADA del servicio (la base de comparación); vacío si no hay inicial cerrada.
  abstract listarAngulosConBaseInicial(servicioId: string): Promise<string[]>;
  // Toma `confirmada` del ángulo en la inspección INICIAL CERRADA del servicio, o null (guía de la captura final, D7).
  abstract obtenerTomaInicialVigente(servicioId: string, angulo: string): Promise<TomaRegistro | null>;
  // hu18_registrar_excepcion: idempotente por (ángulo, motivo); aplica el tope efectivo con la inspección bloqueada.
  abstract registrarExcepcion(entrada: EntradaRegistrarExcepcion): Promise<{ repetida: boolean; excepcion: ExcepcionRegistro }>;
  // hu18_retirar_excepcion: pasa a retirada (nunca se borra); idempotente.
  abstract retirarExcepcion(inspeccionId: string, excepcionId: string, userId: string): Promise<{ repetida: boolean }>;
  // hu18_cerrar_inspeccion_final: cierre atómico (exigidos, tope, sustituciones); la hora y el actor los pone la base.
  abstract cerrarInspeccionFinal(entrada: EntradaCerrarInspeccionFinal): Promise<ResultadoCierreFinal>;
  // Horas para el administrador (D19).
  abstract obtenerHitos(servicioId: string): Promise<HitosFinal>;
}
