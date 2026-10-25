import type { EstadoComparativo } from '../domain/estados.js';
import type { Categoria, EstadoDiferencia, ResultadoAngulo } from '../domain/clasificacion.js';
import type { TipoDano } from '../../reportes-inicial/domain/tipos-dano.js';

// HU19 · T28 — Puerto del repositorio del reporte comparativo. Todo cambio pasa por las funciones hu19_* de la base (que repiten las comprobaciones: el
// usuario debe ser el del servicio, el estado debe permitir la operación…); el backend solo traduce lo que devuelven. Hay una implementación con
// Supabase y otra en memoria para las pruebas. Las horas las pone la base (clock_timestamp()).

export interface ServicioParaComparativo {
  id: string;
  estado: string;
  clienteId: string | null;
  conductorUserId: string | null;
  clienteUserId: string | null;
}

export type GeneradoPor = 'ia' | 'manual';
export type MotivoManual = 'ia_apagada' | 'fallo_proveedor' | 'tiempo_agotado' | 'tope_excedido' | 'salida_invalida';
export type MarcaAngulo = 'pendiente' | 'igual' | 'con_diferencias';
export type EstadoIaAngulo = 'no_aplica' | 'pendiente' | 'analizado' | 'fallido';
export type AccionAuditoria = 'confirmar' | 'corregir' | 'descartar' | 'reabrir';

export interface ReporteRegistro {
  id: string;
  servicioId: string;
  estado: EstadoComparativo;
  generadoPor: GeneradoPor;
  motivoManual: MotivoManual | null;
  analisisParcial: boolean;
  sinBasePreexistentes: boolean;
  reporteInicialId: string | null;
  intentos: number;
  llamadas: number;
  tokens: number;
  proveedor: string | null;
  modelo: string | null;
  versionPrompt: string | null;
  angulosExigidos: number | null;
  angulosComparables: number | null;
  angulosConCambios: number | null;
  porcentajeIa: number | null;
  porcentajeFinal: number | null;
  confirmadoAt: Date | null;
  respondidoAt: Date | null;
  conObservaciones: boolean | null;
  comentarioCliente: string | null;
  escaladoAt: Date | null;
  resueltoAt: Date | null;
  motivoResolucion: string | null;
  createdAt: Date;
}

export interface AnguloRegistro {
  id: string;
  reporteId: string;
  angulo: string;
  resultado: ResultadoAngulo;
  fotoInicialId: string | null;
  fotoFinalId: string | null;
  excepcionMotivo: string | null;
  estadoIa: EstadoIaAngulo;
  marca: MarcaAngulo;
  marcadoAt: Date | null;
}

export interface DiferenciaRegistro {
  id: string;
  reporteId: string;
  anguloId: string;
  origen: 'ia' | 'conductor';
  tipoIa: TipoDano | null;
  confianza: number | null;
  descripcionIa: string | null;
  estado: EstadoDiferencia;
  tipoFinal: TipoDano | null;
  hallazgoInicialId: string | null;
  categoria: Categoria | null;
  comentarioConductor: string | null;
  corregidoPor: string | null;
  corregidoAt: Date | null;
  marcaCliente: boolean;
  comentarioCliente: string | null;
}

export interface PreexistenteSugerido {
  angulo: string;
  hallazgoId: string;
  tipo: TipoDano;
  noCoincide: boolean;
}

export interface ParDeFotos {
  angulo: string;
  fotoInicialId: string;
  fotoFinalId: string;
  rutaInicial: string;
  rutaFinal: string;
}

export interface DiferenciaIaNueva {
  tipo: TipoDano;
  confianza: number;
  descripcion: string | null;
}

export interface Consumo {
  llamadas: number;
  tokens: number;
}

export interface ResultadoCreacion {
  // Nulo cuando no hay comparación posible (final no cerrada o sin ángulos).
  reporteId: string | null;
  creado: boolean;
  sinComparacion: boolean;
}

export type ResultadoReclamo = { reclamado: true; intentos: number } | { reclamado: false; estado: EstadoComparativo };

export interface ResultadoAuditoria {
  estado: EstadoDiferencia;
  categoria: Categoria | null;
  marca: MarcaAngulo;
}

export interface ResultadoConfirmacion {
  repetida: boolean;
  porcentaje: number | null;
  exigidos?: number;
  comparables?: number;
  conCambios?: number;
}

export type DecisionCliente = 'validar' | 'desacuerdo';

// Una diferencia que el cliente señala al responder (con un comentario opcional de hasta 280 caracteres).
export interface MarcaCliente {
  diferenciaId: string;
  comentario: string | null;
}

export interface ResultadoRespuesta {
  estado: EstadoComparativo;
  repetida: boolean;
  conObservaciones: boolean | null;
  // Cuántas diferencias se marcaron en esta respuesta (0 si fue una repetición).
  marcas: number;
}

export interface ResultadoResolucion {
  estado: EstadoComparativo;
  repetida: boolean;
}

// La fila de `hu19_senal_cobro` (contrato con HU21, design §12).
export interface SenalCobro {
  servicioId: string;
  reporteEstado: EstadoComparativo | 'sin_reporte';
  // validado → cuándo respondió el cliente; resuelto → cuándo resolvió el administrador; nulo si no aplica.
  reporteResueltoAt: Date | null;
  // Última entrada a «vehiculo_entregado» en el historial; nulo si no hay.
  vehiculoEntregadoAt: Date | null;
  entregadoPorRol: string | null;
  // true si entregó el administrador con motivo (bypass del candado); nulo si no hay entrega.
  entregadoPorBypass: boolean | null;
  // ESTRICTO: reporte validado o resuelto Y vehículo entregado.
  cobroHabilitado: boolean;
}

// Lo que el administrador ve ADEMÁS de la vista completa (hu19_metricas_servicio): tiempos y conteos, sin datos personales ni texto libre.
export interface MetricasAdmin {
  // Desde que el conductor confirmó hasta que el cliente respondió; nulo si aún no ocurre.
  segundosHastaRespuesta: number | null;
  // Desde que el reporte pasó a administración hasta que se resolvió; nulo si aún no ocurre.
  segundosHastaResolucion: number | null;
  diferencias: {
    propuestasIa: number;
    confirmadas: number;
    corregidas: number;
    descartadas: number;
    agregadasAMano: number;
    preexistentes: number;
    danosNuevos: number;
    alteracionesPintura: number;
    marcadasPorCliente: number;
  };
}

export interface DatosFinAnalisis {
  proveedor: string;
  modelo: string;
  versionPrompt: string;
  // Motivo si el análisis termina en modo manual; nulo si terminó bien (borrador_ia, posiblemente parcial).
  motivoManual: MotivoManual | null;
}

export abstract class ComparativosRepositorio {
  // --- Lecturas ---
  abstract obtenerServicio(servicioId: string): Promise<ServicioParaComparativo | null>;
  abstract obtenerReporteDeServicio(servicioId: string): Promise<ReporteRegistro | null>;
  abstract obtenerReporte(reporteId: string): Promise<ReporteRegistro | null>;
  abstract listarAngulos(reporteId: string): Promise<AnguloRegistro[]>;
  abstract listarDiferencias(reporteId: string): Promise<DiferenciaRegistro[]>;
  abstract sugerirPreexistentes(reporteId: string): Promise<PreexistenteSugerido[]>;
  // Las rutas de las dos fotos de cada ángulo comparable (el backend las lee del bucket privado; nunca viajan al cliente).
  abstract paresDelReporte(reporteId: string): Promise<ParDeFotos[]>;
  // La ruta de una foto SOLO si pertenece a un ángulo del reporte; si no, nulo.
  abstract rutaDeFotoDelReporte(reporteId: string, fotoId: string): Promise<string | null>;
  abstract pendientesDeCreacion(limite: number): Promise<Array<{ servicioId: string; clienteId: string }>>;
  abstract listarGenerandoReclamables(leaseSegundos: number): Promise<string[]>;

  // --- Escrituras por funciones de la base ---
  abstract crearReporte(servicioId: string, angulos: readonly string[], iaActiva: boolean): Promise<ResultadoCreacion>;
  abstract reclamarReporte(reporteId: string, maxIntentos: number, leaseSegundos: number): Promise<ResultadoReclamo>;
  abstract liberarReclamo(reporteId: string): Promise<void>;
  abstract sumarConsumo(reporteId: string, consumo: Consumo): Promise<void>;
  abstract registrarAngulo(reporteId: string, angulo: string, diferencias: readonly DiferenciaIaNueva[], consumo: Consumo, hash: string): Promise<{ repetido: boolean }>;
  abstract fallarAngulo(reporteId: string, angulo: string, consumo: Consumo): Promise<void>;
  abstract terminarAnalisis(reporteId: string, datos: DatosFinAnalisis): Promise<{ estado: EstadoComparativo; repetida: boolean }>;
  abstract auditarDiferencia(
    diferenciaId: string,
    usuarioId: string,
    accion: AccionAuditoria,
    opciones: { tipoFinal?: TipoDano; hallazgoInicialId?: string | null; comentario?: string | null },
  ): Promise<ResultadoAuditoria>;
  abstract agregarDiferencia(
    reporteId: string,
    angulo: string,
    usuarioId: string,
    entrada: { tipo: TipoDano; hallazgoInicialId?: string | null; comentario?: string | null },
  ): Promise<{ id: string; categoria: Categoria }>;
  abstract marcarAngulo(reporteId: string, angulo: string, usuarioId: string, marca: 'igual' | 'pendiente'): Promise<{ marca: MarcaAngulo; repetida: boolean }>;
  abstract marcarAngulosSinDiferencias(reporteId: string, usuarioId: string): Promise<{ marcados: number }>;
  abstract confirmarReporte(reporteId: string, usuarioId: string): Promise<ResultadoConfirmacion>;

  // --- 19-B: el cliente responde y el administrador resuelve ---
  abstract responderReporte(
    reporteId: string,
    usuarioId: string,
    decision: DecisionCliente,
    comentario: string | null,
    marcas: readonly MarcaCliente[],
  ): Promise<ResultadoRespuesta>;
  abstract resolverDesacuerdo(reporteId: string, adminId: string, motivo: string): Promise<ResultadoResolucion>;
  // La señal de cobro de un servicio (una fila siempre: sin reporte ⇒ «sin_reporte» y cobro deshabilitado).
  abstract obtenerSenalCobro(servicioId: string): Promise<SenalCobro>;
  // Métricas del servicio para el administrador; nulo si no hay reporte.
  abstract metricasServicio(servicioId: string): Promise<MetricasAdmin | null>;
}
