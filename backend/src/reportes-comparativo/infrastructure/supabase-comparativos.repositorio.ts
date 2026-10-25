import { Logger } from '@nestjs/common';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ConfigService } from '@nestjs/config';
import {
  ComparativosRepositorio,
  type AccionAuditoria,
  type AnguloRegistro,
  type Consumo,
  type DatosFinAnalisis,
  type DecisionCliente,
  type DiferenciaIaNueva,
  type DiferenciaRegistro,
  type EstadoIaAngulo,
  type MarcaAngulo,
  type MarcaCliente,
  type MetricasAdmin,
  type MotivoManual,
  type ParDeFotos,
  type PreexistenteSugerido,
  type ReporteRegistro,
  type ResultadoAuditoria,
  type ResultadoConfirmacion,
  type ResultadoCreacion,
  type SenalCobro,
  type ResultadoRespuesta,
  type ResultadoResolucion,
  type ResultadoReclamo,
  type ServicioParaComparativo,
} from '../application/comparativos.repositorio.js';
import { ErrorComparativo, traducirErrorBase } from '../application/errores-comparativo.js';
import { CATEGORIAS, ESTADOS_DIFERENCIA, RESULTADOS_ANGULO, type Categoria, type EstadoDiferencia, type ResultadoAngulo } from '../domain/clasificacion.js';
import { esEstadoComparativo, type EstadoComparativo } from '../domain/estados.js';
import { esTipoDano, type TipoDano } from '../../reportes-inicial/domain/tipos-dano.js';

// HU19 · T28 — Repositorio del reporte comparativo con Supabase y la LLAVE DE SERVICIO (solo existe en el backend): la app no toca estas tablas. Las reglas
// (transiciones, el usuario debe ser el del servicio, el valor de la IA inmutable, reporte definitivo) viven en las funciones hu19_* y en los triggers de la
// migración A; aquí solo se llaman y se traduce lo que devuelven. Todo error de la base sale como ErrorComparativo (404/409/400/503), nunca crudo ni como
// un 500. Privacidad: el registro lleva solo la operación y el código de la base, nunca el mensaje, los detalles, los ids ni las rutas. No se borra nada:
// ningún método usa «delete» (las cascadas las hace la base). La hora de las escrituras la pone la base.

const COLUMNAS_REPORTE =
  'id, servicio_id, estado, generado_por, motivo_manual, analisis_parcial, sin_base_preexistentes, reporte_inicial_id, intentos, llamadas, tokens, proveedor, modelo, ' +
  'version_prompt, angulos_exigidos, angulos_comparables, angulos_con_cambios, porcentaje_ia, porcentaje_final, confirmado_at, respondido_at, con_observaciones, ' +
  'comentario_cliente, escalado_at, resuelto_at, motivo_resolucion, created_at';
const COLUMNAS_ANGULO = 'id, reporte_id, angulo, resultado, foto_inicial_id, foto_final_id, excepcion_motivo, estado_ia, marca, marcado_at';
const COLUMNAS_DIFERENCIA =
  'id, reporte_id, angulo_id, origen, tipo_ia, confianza, descripcion_ia, estado, tipo_final, hallazgo_inicial_id, categoria, comentario_conductor, corregido_por, corregido_at, marca_cliente, comentario_cliente';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Los barridos nunca traen más de esto de una vez.
const MAX_BARRIDO = 200;

const MOTIVOS: readonly string[] = ['ia_apagada', 'fallo_proveedor', 'tiempo_agotado', 'tope_excedido', 'salida_invalida'];
const ESTADOS_IA: readonly string[] = ['no_aplica', 'pendiente', 'analizado', 'fallido'];
const MARCAS: readonly string[] = ['pendiente', 'igual', 'con_diferencias'];

type Json = Record<string, unknown>;
const esObjeto = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const roto = () => new ErrorComparativo('NO_DISPONIBLE'); // una respuesta con una forma que no esperamos: 503, no un TypeError

function texto(v: unknown): string {
  if (typeof v !== 'string') throw roto();
  return v;
}
const textoONulo = (v: unknown): string | null => (typeof v === 'string' ? v : null);
function numero(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw roto();
  return v;
}
// numeric(…) llega como número o como texto según el cliente: ambos valen.
const numeroONulo = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
};
function fecha(v: unknown): Date {
  const d = new Date(texto(v));
  if (Number.isNaN(d.getTime())) throw roto();
  return d;
}
const fechaONula = (v: unknown): Date | null => (v === null || v === undefined ? null : fecha(v));
const enLista = <T extends string>(lista: readonly string[], v: unknown): T => {
  if (typeof v !== 'string' || !lista.includes(v)) throw roto();
  return v as T;
};

function leerReporte(f: unknown): ReporteRegistro {
  if (!esObjeto(f)) throw roto();
  const estado = f.estado;
  if (!esEstadoComparativo(estado)) throw roto();
  return {
    id: texto(f.id),
    servicioId: texto(f.servicio_id),
    estado,
    generadoPor: enLista<'ia' | 'manual'>(['ia', 'manual'], f.generado_por),
    motivoManual: f.motivo_manual === null ? null : enLista<MotivoManual>(MOTIVOS, f.motivo_manual),
    analisisParcial: f.analisis_parcial === true,
    sinBasePreexistentes: f.sin_base_preexistentes === true,
    reporteInicialId: textoONulo(f.reporte_inicial_id),
    intentos: numero(f.intentos),
    llamadas: numero(f.llamadas),
    tokens: numero(f.tokens),
    proveedor: textoONulo(f.proveedor),
    modelo: textoONulo(f.modelo),
    versionPrompt: textoONulo(f.version_prompt),
    angulosExigidos: numeroONulo(f.angulos_exigidos),
    angulosComparables: numeroONulo(f.angulos_comparables),
    angulosConCambios: numeroONulo(f.angulos_con_cambios),
    porcentajeIa: numeroONulo(f.porcentaje_ia),
    porcentajeFinal: numeroONulo(f.porcentaje_final),
    confirmadoAt: fechaONula(f.confirmado_at),
    respondidoAt: fechaONula(f.respondido_at),
    conObservaciones: typeof f.con_observaciones === 'boolean' ? f.con_observaciones : null,
    comentarioCliente: textoONulo(f.comentario_cliente),
    escaladoAt: fechaONula(f.escalado_at),
    resueltoAt: fechaONula(f.resuelto_at),
    motivoResolucion: textoONulo(f.motivo_resolucion),
    createdAt: fecha(f.created_at),
  };
}

function leerAngulo(f: unknown): AnguloRegistro {
  if (!esObjeto(f)) throw roto();
  return {
    id: texto(f.id),
    reporteId: texto(f.reporte_id),
    angulo: texto(f.angulo),
    resultado: enLista<ResultadoAngulo>(RESULTADOS_ANGULO, f.resultado),
    fotoInicialId: textoONulo(f.foto_inicial_id),
    fotoFinalId: textoONulo(f.foto_final_id),
    excepcionMotivo: textoONulo(f.excepcion_motivo),
    estadoIa: enLista<EstadoIaAngulo>(ESTADOS_IA, f.estado_ia),
    marca: enLista<MarcaAngulo>(MARCAS, f.marca),
    marcadoAt: fechaONula(f.marcado_at),
  };
}

function leerTipoONulo(v: unknown): TipoDano | null {
  if (v === null || v === undefined) return null;
  if (!esTipoDano(v)) throw roto();
  return v;
}

function leerDiferencia(f: unknown): DiferenciaRegistro {
  if (!esObjeto(f)) throw roto();
  return {
    id: texto(f.id),
    reporteId: texto(f.reporte_id),
    anguloId: texto(f.angulo_id),
    origen: enLista<'ia' | 'conductor'>(['ia', 'conductor'], f.origen),
    tipoIa: leerTipoONulo(f.tipo_ia),
    confianza: numeroONulo(f.confianza),
    descripcionIa: textoONulo(f.descripcion_ia),
    estado: enLista<EstadoDiferencia>(ESTADOS_DIFERENCIA, f.estado),
    tipoFinal: leerTipoONulo(f.tipo_final),
    hallazgoInicialId: textoONulo(f.hallazgo_inicial_id),
    categoria: f.categoria === null || f.categoria === undefined ? null : enLista<Categoria>(CATEGORIAS, f.categoria),
    comentarioConductor: textoONulo(f.comentario_conductor),
    corregidoPor: textoONulo(f.corregido_por),
    corregidoAt: fechaONula(f.corregido_at),
    marcaCliente: f.marca_cliente === true,
    comentarioCliente: textoONulo(f.comentario_cliente),
  };
}

export function crearClienteAdmin(config: ConfigService): SupabaseClient {
  return createClient(config.getOrThrow<string>('SUPABASE_URL'), config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export class SupabaseComparativosRepositorio extends ComparativosRepositorio {
  constructor(
    private readonly admin: SupabaseClient,
    // La hora del SERVIDOR.
    private readonly ahora: () => Date = () => new Date(),
    private readonly logger: Pick<Logger, 'error'> = new Logger(SupabaseComparativosRepositorio.name),
  ) {
    super();
  }

  private fallar(operacion: string, error: unknown): never {
    const traducido = traducirErrorBase(error);
    if (traducido.code === 'NO_DISPONIBLE') {
      const codigo = esObjeto(error) && typeof error.code === 'string' ? error.code : 'sin código';
      this.logger.error(`Comparativo: ${operacion} falló (código ${codigo})`);
    }
    throw traducido;
  }

  private async rpc(operacion: string, funcion: string, parametros: Json): Promise<unknown> {
    const { data, error } = await this.admin.rpc(funcion, parametros);
    if (error) this.fallar(operacion, error);
    return data;
  }

  // --- Lecturas ---
  async obtenerServicio(servicioId: string): Promise<ServicioParaComparativo | null> {
    const { data, error } = await this.admin.from('servicios').select('id, estado, conductor_id, cliente_id').eq('id', servicioId).maybeSingle();
    if (error) this.fallar('obtenerServicio', error);
    if (!esObjeto(data) || typeof data.id !== 'string' || typeof data.estado !== 'string') return null;
    const userDe = async (tabla: 'conductores' | 'clientes', id: unknown): Promise<string | null> => {
      if (typeof id !== 'string') return null;
      const r = await this.admin.from(tabla).select('user_id').eq('id', id).maybeSingle();
      if (r.error) this.fallar('obtenerServicio', r.error);
      return esObjeto(r.data) && typeof r.data.user_id === 'string' ? r.data.user_id : null;
    };
    const [conductorUserId, clienteUserId] = await Promise.all([userDe('conductores', data.conductor_id), userDe('clientes', data.cliente_id)]);
    return { id: data.id, estado: data.estado, clienteId: textoONulo(data.cliente_id), conductorUserId, clienteUserId };
  }

  async obtenerReporteDeServicio(servicioId: string): Promise<ReporteRegistro | null> {
    const { data, error } = await this.admin.from('reportes_comparativos').select(COLUMNAS_REPORTE).eq('servicio_id', servicioId).maybeSingle();
    if (error) this.fallar('obtenerReporteDeServicio', error);
    return data ? leerReporte(data) : null;
  }

  async obtenerReporte(reporteId: string): Promise<ReporteRegistro | null> {
    const { data, error } = await this.admin.from('reportes_comparativos').select(COLUMNAS_REPORTE).eq('id', reporteId).maybeSingle();
    if (error) this.fallar('obtenerReporte', error);
    return data ? leerReporte(data) : null;
  }

  async listarAngulos(reporteId: string): Promise<AnguloRegistro[]> {
    const { data, error } = await this.admin.from('comparativo_angulos').select(COLUMNAS_ANGULO).eq('reporte_id', reporteId).order('angulo', { ascending: true });
    if (error) this.fallar('listarAngulos', error);
    return (data ?? []).map(leerAngulo);
  }

  async listarDiferencias(reporteId: string): Promise<DiferenciaRegistro[]> {
    const { data, error } = await this.admin.from('comparativo_diferencias').select(COLUMNAS_DIFERENCIA).eq('reporte_id', reporteId).order('created_at', { ascending: true });
    if (error) this.fallar('listarDiferencias', error);
    return (data ?? []).map(leerDiferencia);
  }

  async sugerirPreexistentes(reporteId: string): Promise<PreexistenteSugerido[]> {
    const data = await this.rpc('sugerirPreexistentes', 'hu19_sugerir_preexistentes', { p_reporte_id: reporteId });
    if (!Array.isArray(data)) throw roto();
    return data.map((f): PreexistenteSugerido => {
      if (!esObjeto(f) || !esTipoDano(f.tipo)) throw roto();
      return { angulo: texto(f.angulo), hallazgoId: texto(f.hallazgo_id), tipo: f.tipo, noCoincide: f.no_coincide === true };
    });
  }

  async paresDelReporte(reporteId: string): Promise<ParDeFotos[]> {
    const data = await this.rpc('paresDelReporte', 'hu19_pares_reporte', { p_reporte_id: reporteId });
    if (!Array.isArray(data)) throw roto();
    return data.map((f): ParDeFotos => {
      if (!esObjeto(f)) throw roto();
      return { angulo: texto(f.angulo), fotoInicialId: texto(f.foto_inicial_id), fotoFinalId: texto(f.foto_final_id), rutaInicial: texto(f.ruta_inicial), rutaFinal: texto(f.ruta_final) };
    });
  }

  async rutaDeFotoDelReporte(reporteId: string, fotoId: string): Promise<string | null> {
    // El id va dentro de un filtro de PostgREST: solo un UUID puede llegar hasta ahí.
    if (!UUID.test(fotoId) || !UUID.test(reporteId)) return null;
    const { data: angulos, error } = await this.admin
      .from('comparativo_angulos')
      .select('id')
      .eq('reporte_id', reporteId)
      .or(`foto_inicial_id.eq.${fotoId},foto_final_id.eq.${fotoId}`)
      .limit(1);
    if (error) this.fallar('rutaDeFotoDelReporte', error);
    if (!angulos || angulos.length === 0) return null;
    const { data, error: eFoto } = await this.admin.from('inspeccion_fotos').select('foto_url').eq('id', fotoId).maybeSingle();
    if (eFoto) this.fallar('rutaDeFotoDelReporte', eFoto);
    return esObjeto(data) && typeof data.foto_url === 'string' ? data.foto_url : null;
  }

  async pendientesDeCreacion(limite: number): Promise<Array<{ servicioId: string; clienteId: string }>> {
    const data = await this.rpc('pendientesDeCreacion', 'hu19_pendientes_de_creacion', { p_limite: limite });
    if (!Array.isArray(data)) throw roto();
    return data.map((f) => {
      if (!esObjeto(f)) throw roto();
      return { servicioId: texto(f.servicio_id), clienteId: texto(f.cliente_id) };
    });
  }

  async listarGenerandoReclamables(leaseSegundos: number): Promise<string[]> {
    const corte = new Date(this.ahora().getTime() - leaseSegundos * 1000).toISOString();
    const { data, error } = await this.admin
      .from('reportes_comparativos')
      .select('id')
      .eq('estado', 'generando')
      .or(`reclamado_at.is.null,reclamado_at.lt.${corte}`)
      .limit(MAX_BARRIDO);
    if (error) this.fallar('listarGenerandoReclamables', error);
    return (data ?? []).map((f) => texto((f as Json).id));
  }

  // --- Escrituras por funciones de la base ---
  async crearReporte(servicioId: string, angulos: readonly string[], iaActiva: boolean): Promise<ResultadoCreacion> {
    const data = await this.rpc('crearReporte', 'hu19_crear_reporte', { p_servicio_id: servicioId, p_angulos: [...angulos], p_ia_activa: iaActiva });
    if (!esObjeto(data) || typeof data.creado !== 'boolean' || typeof data.sin_comparacion !== 'boolean') throw roto();
    if (data.sin_comparacion) return { reporteId: null, creado: false, sinComparacion: true };
    return { reporteId: texto(data.id), creado: data.creado, sinComparacion: false };
  }

  async reclamarReporte(reporteId: string, maxIntentos: number, leaseSegundos: number): Promise<ResultadoReclamo> {
    const data = await this.rpc('reclamarReporte', 'hu19_reclamar_reporte', { p_reporte_id: reporteId, p_max_intentos: maxIntentos, p_lease_segundos: leaseSegundos });
    if (!esObjeto(data) || typeof data.reclamado !== 'boolean') throw roto();
    if (data.reclamado) return { reclamado: true, intentos: numero(data.intentos) };
    if (!esEstadoComparativo(data.estado)) throw roto();
    return { reclamado: false, estado: data.estado };
  }

  async liberarReclamo(reporteId: string): Promise<void> {
    await this.rpc('liberarReclamo', 'hu19_liberar_reclamo', { p_reporte_id: reporteId });
  }

  async sumarConsumo(reporteId: string, consumo: Consumo): Promise<void> {
    await this.rpc('sumarConsumo', 'hu19_sumar_consumo', { p_reporte_id: reporteId, p_llamadas: consumo.llamadas, p_tokens: consumo.tokens });
  }

  async registrarAngulo(reporteId: string, angulo: string, diferencias: readonly DiferenciaIaNueva[], consumo: Consumo, hash: string): Promise<{ repetido: boolean }> {
    const data = await this.rpc('registrarAngulo', 'hu19_registrar_angulo', {
      p_reporte_id: reporteId,
      p_angulo: angulo,
      p_diferencias: diferencias.map((d) => ({ tipo: d.tipo, confianza: d.confianza, descripcion: d.descripcion })),
      p_llamadas: consumo.llamadas,
      p_tokens: consumo.tokens,
      p_hash: hash,
    });
    if (!esObjeto(data) || typeof data.repetido !== 'boolean') throw roto();
    return { repetido: data.repetido };
  }

  async fallarAngulo(reporteId: string, angulo: string, consumo: Consumo): Promise<void> {
    await this.rpc('fallarAngulo', 'hu19_fallar_angulo', { p_reporte_id: reporteId, p_angulo: angulo, p_llamadas: consumo.llamadas, p_tokens: consumo.tokens });
  }

  async terminarAnalisis(reporteId: string, datos: DatosFinAnalisis): Promise<{ estado: EstadoComparativo; repetida: boolean }> {
    const data = await this.rpc('terminarAnalisis', 'hu19_terminar_analisis', {
      p_reporte_id: reporteId,
      p_proveedor: datos.proveedor,
      p_modelo: datos.modelo,
      p_version_prompt: datos.versionPrompt,
      p_motivo_manual: datos.motivoManual,
    });
    if (!esObjeto(data) || !esEstadoComparativo(data.estado) || typeof data.repetida !== 'boolean') throw roto();
    return { estado: data.estado, repetida: data.repetida };
  }

  async auditarDiferencia(
    diferenciaId: string,
    usuarioId: string,
    accion: AccionAuditoria,
    opciones: { tipoFinal?: TipoDano; hallazgoInicialId?: string | null; comentario?: string | null },
  ): Promise<ResultadoAuditoria> {
    const data = await this.rpc('auditarDiferencia', 'hu19_auditar_diferencia', {
      p_diferencia_id: diferenciaId,
      p_usuario: usuarioId,
      p_accion: accion,
      p_tipo_final: opciones.tipoFinal ?? null,
      p_hallazgo_inicial_id: opciones.hallazgoInicialId ?? null,
      p_comentario: opciones.comentario ?? null,
    });
    if (!esObjeto(data)) throw roto();
    return {
      estado: enLista<EstadoDiferencia>(ESTADOS_DIFERENCIA, data.estado),
      categoria: data.categoria === null || data.categoria === undefined ? null : enLista<Categoria>(CATEGORIAS, data.categoria),
      marca: enLista<MarcaAngulo>(MARCAS, data.marca),
    };
  }

  async agregarDiferencia(
    reporteId: string,
    angulo: string,
    usuarioId: string,
    entrada: { tipo: TipoDano; hallazgoInicialId?: string | null; comentario?: string | null },
  ): Promise<{ id: string; categoria: Categoria }> {
    const data = await this.rpc('agregarDiferencia', 'hu19_agregar_diferencia', {
      p_reporte_id: reporteId,
      p_angulo: angulo,
      p_usuario: usuarioId,
      p_tipo: entrada.tipo,
      p_hallazgo_inicial_id: entrada.hallazgoInicialId ?? null,
      p_comentario: entrada.comentario ?? null,
    });
    if (!esObjeto(data)) throw roto();
    return { id: texto(data.id), categoria: enLista<Categoria>(CATEGORIAS, data.categoria) };
  }

  async marcarAngulo(reporteId: string, angulo: string, usuarioId: string, marca: 'igual' | 'pendiente'): Promise<{ marca: MarcaAngulo; repetida: boolean }> {
    const data = await this.rpc('marcarAngulo', 'hu19_marcar_angulo', { p_reporte_id: reporteId, p_angulo: angulo, p_usuario: usuarioId, p_marca: marca });
    if (!esObjeto(data) || typeof data.repetida !== 'boolean') throw roto();
    return { marca: enLista<MarcaAngulo>(MARCAS, data.marca), repetida: data.repetida };
  }

  async marcarAngulosSinDiferencias(reporteId: string, usuarioId: string): Promise<{ marcados: number }> {
    const data = await this.rpc('marcarAngulosSinDiferencias', 'hu19_marcar_angulos_sin_diferencias', { p_reporte_id: reporteId, p_usuario: usuarioId });
    if (!esObjeto(data)) throw roto();
    return { marcados: numero(data.marcados) };
  }

  async confirmarReporte(reporteId: string, usuarioId: string): Promise<ResultadoConfirmacion> {
    const data = await this.rpc('confirmarReporte', 'hu19_confirmar_reporte', { p_reporte_id: reporteId, p_usuario: usuarioId });
    if (!esObjeto(data) || typeof data.repetida !== 'boolean') throw roto();
    const resultado: ResultadoConfirmacion = { repetida: data.repetida, porcentaje: numeroONulo(data.porcentaje) };
    if (!data.repetida) {
      resultado.exigidos = numero(data.exigidos);
      resultado.comparables = numero(data.comparables);
      resultado.conCambios = numero(data.con_cambios);
    }
    return resultado;
  }

  // hu19_responder_reporte: el cliente dueño valida o registra su desacuerdo. Las marcas viajan como [{ diferencia_id, comentario }].
  async responderReporte(reporteId: string, usuarioId: string, decision: DecisionCliente, comentario: string | null, marcas: readonly MarcaCliente[]): Promise<ResultadoRespuesta> {
    const data = await this.rpc('responderReporte', 'hu19_responder_reporte', {
      p_reporte_id: reporteId,
      p_usuario: usuarioId,
      p_decision: decision,
      p_comentario: comentario,
      p_marcas: marcas.map((m) => ({ diferencia_id: m.diferenciaId, comentario: m.comentario })),
    });
    if (!esObjeto(data) || typeof data.repetida !== 'boolean' || !esEstadoComparativo(data.estado)) throw roto();
    return {
      estado: data.estado,
      repetida: data.repetida,
      conObservaciones: typeof data.con_observaciones === 'boolean' ? data.con_observaciones : null,
      marcas: data.repetida ? 0 : numero(data.marcas),
    };
  }

  // hu19_senal_cobro: la función devuelve UNA fila (una tabla de una fila). Sin reporte o con un servicio inexistente, «sin_reporte».
  async obtenerSenalCobro(servicioId: string): Promise<SenalCobro> {
    const data = await this.rpc('obtenerSenalCobro', 'hu19_senal_cobro', { p_servicio_id: servicioId });
    const fila: unknown = Array.isArray(data) ? data[0] : data;
    if (!esObjeto(fila) || typeof fila.cobro_habilitado !== 'boolean') throw roto();
    const estado = fila.reporte_estado;
    if (estado !== 'sin_reporte' && !esEstadoComparativo(estado)) throw roto();
    return {
      servicioId,
      reporteEstado: estado,
      reporteResueltoAt: fechaONula(fila.reporte_resuelto_at),
      vehiculoEntregadoAt: fechaONula(fila.vehiculo_entregado_at),
      entregadoPorRol: textoONulo(fila.entregado_por_rol),
      entregadoPorBypass: typeof fila.entregado_por_bypass === 'boolean' ? fila.entregado_por_bypass : null,
      cobroHabilitado: fila.cobro_habilitado,
    };
  }

  // hu19_metricas_servicio: un JSON; sin reporte trae `reporte_id: null`.
  async metricasServicio(servicioId: string): Promise<MetricasAdmin | null> {
    const data = await this.rpc('metricasServicio', 'hu19_metricas_servicio', { p_servicio_id: servicioId });
    if (!esObjeto(data)) throw roto();
    if (data.reporte_id === null) return null;
    const d = data.diferencias;
    if (!esObjeto(d)) throw roto();
    return {
      segundosHastaRespuesta: numeroONulo(data.segundos_hasta_respuesta),
      segundosHastaResolucion: numeroONulo(data.segundos_hasta_resolucion),
      diferencias: {
        propuestasIa: numero(d.propuestas_ia),
        confirmadas: numero(d.confirmadas),
        corregidas: numero(d.corregidas),
        descartadas: numero(d.descartadas),
        agregadasAMano: numero(d.agregadas_a_mano),
        preexistentes: numero(d.preexistentes),
        danosNuevos: numero(d.danos_nuevos),
        alteracionesPintura: numero(d.alteraciones_pintura),
        marcadasPorCliente: numero(d.marcadas_por_cliente),
      },
    };
  }

  // hu19_resolver_desacuerdo: el administrador resuelve con un motivo (10 a 500 caracteres).
  async resolverDesacuerdo(reporteId: string, adminId: string, motivo: string): Promise<ResultadoResolucion> {
    const data = await this.rpc('resolverDesacuerdo', 'hu19_resolver_desacuerdo', { p_reporte_id: reporteId, p_admin: adminId, p_motivo: motivo });
    if (!esObjeto(data) || typeof data.repetida !== 'boolean' || !esEstadoComparativo(data.estado)) throw roto();
    return { estado: data.estado, repetida: data.repetida };
  }
}

