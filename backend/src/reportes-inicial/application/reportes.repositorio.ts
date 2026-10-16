import type { EstadoReporte } from '../domain/estados.js';
import type { TipoDano } from '../domain/tipos-dano.js';
import type { ZonaAproximada } from '../domain/validador-salida.js';

// HU15 · T08 — Puerto del repositorio de reportes. Cada método de ESCRITURA corresponde a una función hu15_* de la migración B (o a un
// UPDATE/INSERT que sus triggers protegen); la implementación con Supabase y la llave de servicio llega en T15 y el repositorio en memoria
// (testing/) imita las mismas reglas. Contrato: los métodos lanzan ErrorReporte ya traducido (nunca el error crudo de la base). Todo el
// acceso es por el backend con la llave de servicio: la app no toca estas tablas. Las horas las pone la base (`now()`, dentro de las funciones), nunca el teléfono; la única que viaja desde el backend es la del aviso de «visto» (la hora del servidor).

export type GeneradoPor = 'ia' | 'manual';
export type MotivoManual = 'ia_apagada' | 'fallo_proveedor' | 'tiempo_agotado' | 'tope_excedido' | 'salida_invalida' | 'ajuste_discrepancia';
export type OrigenHallazgo = 'ia' | 'conductor' | 'cliente';
export type EstadoHallazgo = 'propuesto' | 'confirmado' | 'descartado' | 'agregado_a_mano';

// Lo mínimo del servicio que hace falta para decidir quién puede qué. Los dos `…UserId` son user ids de Auth (o null si no hay).
export interface ServicioParaReporte {
  id: string;
  estado: string;
  conductorUserId: string | null;
  clienteUserId: string | null;
}

export interface InspeccionParaReporte {
  id: string;
  servicioId: string;
  estado: 'en_curso' | 'cerrada';
}

// Una toma de la inspección. `ruta` es la ruta privada del objeto en el bucket: NUNCA sale hacia la app.
export interface FotoDeInspeccion {
  id: string;
  inspeccionId: string;
  angulo: string;
  ruta: string;
  estado: string;
}

export interface ReporteRegistro {
  id: string;
  inspeccionId: string;
  servicioId: string;
  version: number;
  estado: EstadoReporte;
  generadoPor: GeneradoPor;
  motivoManual: MotivoManual | null;
  analisisParcial: boolean;
  // Coordinación del análisis asíncrono.
  reclamadoAt: Date | null;
  intentos: number;
  lotesCompletados: number;
  llamadas: number;
  tokens: number;
  // Trazabilidad de IA (nunca la respuesta cruda: solo su hash).
  proveedor: string | null;
  modelo: string | null;
  versionPrompt: string | null;
  hashRespuesta: string | null;
  // Flujo humano.
  revisadoPor: string | null;
  revisadoAt: Date | null;
  enviadoAt: Date | null;
  respondidoPor: string | null;
  respondidoAt: Date | null;
  conCorrecciones: boolean | null;
  comentarioCliente: string | null;
  ronda: number;
  escaladoAt: Date | null;
  vistoConductorAt: Date | null;
  createdAt: Date;
}

export interface HallazgoRegistro {
  id: string;
  reporteId: string;
  fotoId: string;
  tipo: TipoDano;
  zona: ZonaAproximada | null;
  // Solo los hallazgos de IA la llevan. El número nunca sale del backend (al conductor solo llega la banda; al cliente, nada).
  confianza: number | null;
  origen: OrigenHallazgo;
  estado: EstadoHallazgo;
  descripcion: string | null;
  comentario: string | null;
  noCoincide: boolean;
  comentarioCliente: string | null;
  autorId: string | null;
}

export interface HallazgoIaNuevo {
  fotoId: string;
  tipo: TipoDano;
  zona: ZonaAproximada | null;
  confianza: number;
  descripcion: string | null;
}

export interface ConsumoDeLote {
  llamadas: number;
  tokens: number;
  // 1 si el lote terminó bien, 0 si la llamada falló (así un reintento retoma solo los lotes que faltan).
  lotes: number;
}

export interface DatosFinAnalisis {
  proveedor: string | null;
  modelo: string | null;
  versionPrompt: string | null;
  hash: string | null;
  // null = el análisis terminó bien (borrador_ia); un motivo = borrador_manual.
  motivoManual: MotivoManual | null;
  parcial: boolean;
}

export interface CambiosAuditoria {
  estado?: 'confirmado' | 'descartado';
  comentario?: string | null;
}

export interface EntradaHallazgoManual {
  fotoId: string;
  tipo: TipoDano;
  zona: ZonaAproximada | null;
  comentario: string | null;
  autorId: string;
}

export interface MarcaCliente {
  hallazgoId: string;
  noCoincide: boolean;
  comentario: string | null;
}

export interface AgregadoCliente {
  fotoId: string;
  tipo: TipoDano;
  zona: ZonaAproximada | null;
  comentario: string | null;
}

export interface EntradaRespuesta {
  aceptar: boolean;
  comentario: string | null;
  marcas: MarcaCliente[];
  agregados: AgregadoCliente[];
  maxRondas: number;
}

export type ResultadoReclamo = { reclamado: true; intentos: number } | { reclamado: false; estado: EstadoReporte };
export interface ResultadoFinAnalisis {
  estado: EstadoReporte;
  repetida: boolean;
}
export interface ResultadoEnvio {
  estado: EstadoReporte;
  repetida: boolean;
}
export interface ResultadoRespuesta {
  resultado: 'aceptado' | 'con_discrepancia';
  repetida: boolean;
  conCorrecciones: boolean;
}
export interface ResultadoAjuste {
  reporteId: string;
  repetida: boolean;
}

export interface PendienteCliente {
  servicioId: string;
  reporteId: string;
  version: number;
  enviadoAt: Date;
}

export interface AvisoConductor {
  servicioId: string;
  reporteId: string;
  version: number;
  estado: 'aceptado' | 'con_discrepancia';
  conCorrecciones: boolean;
  respondidoAt: Date;
  escalado: boolean;
}

export abstract class ReportesRepositorio {
  // --- Lecturas de lo que ya existe (HU13) ---
  abstract obtenerServicio(servicioId: string): Promise<ServicioParaReporte | null>;
  // Inspección `inicial` del servicio, o null si todavía no se abrió.
  abstract obtenerInspeccionInicial(servicioId: string): Promise<InspeccionParaReporte | null>;
  // Solo las tomas CONFIRMADAS (las que se analizan y las que puede ver un reporte).
  abstract listarFotosConfirmadas(inspeccionId: string): Promise<FotoDeInspeccion[]>;
  abstract obtenerFoto(fotoId: string): Promise<FotoDeInspeccion | null>;

  // --- Lecturas del reporte ---
  abstract obtenerReporte(reporteId: string): Promise<ReporteRegistro | null>;
  // El reporte vigente (no «reemplazado») del servicio, o null.
  abstract obtenerReporteVigente(servicioId: string): Promise<ReporteRegistro | null>;
  // Todas las versiones de la inspección, de la más antigua a la más nueva.
  abstract listarReportesDeInspeccion(inspeccionId: string): Promise<ReporteRegistro[]>;
  abstract listarHallazgos(reporteId: string): Promise<HallazgoRegistro[]>;
  abstract obtenerHallazgo(hallazgoId: string): Promise<HallazgoRegistro | null>;
  abstract listarPendientesCliente(clienteUserId: string): Promise<PendienteCliente[]>;
  abstract listarAvisosConductor(conductorUserId: string): Promise<AvisoConductor[]>;
  // Reportes «generando» sin reclamo vigente (sin reclamar, liberados o con el reclamo caducado): los que un barrido puede retomar.
  abstract listarGenerandoReclamables(leaseSegundos: number): Promise<string[]>;
  // Tokens gastados por los reportes creados este mes (la base es la fuente, no la memoria del proceso).
  abstract sumarTokensDelMes(): Promise<number>;

  // --- Escrituras (cada una = una función hu15_* o un UPDATE protegido por los triggers) ---
  // hu15_crear_reporte: solo con la inspección inicial cerrada; idempotente (devuelve el vigente).
  abstract crearReporte(inspeccionId: string, iaActiva: boolean): Promise<{ reporte: ReporteRegistro; creado: boolean }>;
  // hu15_reclamar_reporte: actualización condicional, solo uno gana; agotados los intentos pasa solo a borrador_manual.
  abstract reclamarReporte(reporteId: string, maxIntentos: number, leaseSegundos: number): Promise<ResultadoReclamo>;
  // UPDATE reclamado_at = NULL (solo en «generando»): el siguiente barrido puede retomarlo enseguida.
  abstract liberarReclamo(reporteId: string): Promise<void>;
  // hu15_agregar_hallazgos_ia: solo en «generando»; todo o nada.
  abstract agregarHallazgosIa(reporteId: string, hallazgos: HallazgoIaNuevo[], consumo: ConsumoDeLote): Promise<{ insertados: number }>;
  // hu15_terminar_analisis: borrador_ia o borrador_manual; idempotente.
  abstract terminarAnalisis(reporteId: string, datos: DatosFinAnalisis): Promise<ResultadoFinAnalisis>;
  // Auditoría del conductor (solo en borrador): confirmar o descartar y/o comentar. Un hallazgo revisado no vuelve a «propuesto».
  abstract auditarHallazgo(hallazgoId: string, cambios: CambiosAuditoria): Promise<HallazgoRegistro>;
  abstract agregarHallazgoManual(reporteId: string, entrada: EntradaHallazgoManual): Promise<HallazgoRegistro>;
  // hu15_enviar_reporte: `usuarioId` debe ser el conductor asignado (si no, «no existe»); ningún hallazgo puede quedar «propuesto».
  abstract enviarReporte(reporteId: string, usuarioId: string): Promise<ResultadoEnvio>;
  // hu15_responder_reporte: `usuarioId` debe ser el cliente dueño (si no, «no existe»); atómico e idempotente.
  abstract responderReporte(reporteId: string, usuarioId: string, entrada: EntradaRespuesta): Promise<ResultadoRespuesta>;
  // hu15_ajustar_reporte: solo desde con_discrepancia; nace la versión siguiente como borrador manual (sin IA); idempotente.
  abstract ajustarReporte(reporteId: string, usuarioId: string): Promise<ResultadoAjuste>;
  // Marca el aviso como visto (hora del servidor, no la del teléfono). En un reporte definitivo se permite UNA sola vez.
  abstract marcarVisto(reporteId: string): Promise<void>;
}
