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
}
