import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ErrorReporte, traducirErrorBase } from '../application/errores-reporte.js';
import {
  ReportesRepositorio,
  type AvisoConductor,
  type CambiosAuditoria,
  type ConsumoDeLote,
  type DatosFinAnalisis,
  type EntradaHallazgoManual,
  type EntradaRespuesta,
  type EstadoHallazgo,
  type FotoDeInspeccion,
  type GeneradoPor,
  type HallazgoIaNuevo,
  type HallazgoRegistro,
  type InspeccionParaReporte,
  type MotivoManual,
  type OrigenHallazgo,
  type PendienteCliente,
  type ReporteRegistro,
  type ResultadoAjuste,
  type ResultadoEnvio,
  type ResultadoFinAnalisis,
  type ResultadoReclamo,
  type ResultadoRespuesta,
  type ServicioParaReporte,
} from '../application/reportes.repositorio.js';
import { ESTADOS_REPORTE, type EstadoReporte } from '../domain/estados.js';
import { esTipoDano } from '../domain/tipos-dano.js';
import type { ZonaAproximada } from '../domain/validador-salida.js';

// HU15 · T15 — Repositorio del reporte con Supabase y la LLAVE DE SERVICIO (solo existe en el backend): la app no toca estas tablas. Las reglas
// (reclamo condicional, transiciones de estado, el usuario debe ser el del servicio, reporte definitivo inmutable) viven en las funciones hu15_* y
// en los triggers de la migración B; aquí solo se llaman y se traduce lo que devuelven. Todo error de la base sale como ErrorReporte (404/409/400/
// 503), nunca crudo ni como un 500. Privacidad: el registro lleva solo la operación y el código de la base, nunca el mensaje, los detalles, los
// ids ni las rutas. No se borra nada: ningún método usa «delete» (los reportes no se borran; las cascadas las hace la base).
// La hora de las escrituras la pone la base (now() dentro de las funciones); la única que viaja desde aquí es la del aviso de «visto» y la de
// los cortes de las consultas, y es la hora del SERVIDOR (nunca la del teléfono).

const COLUMNAS_REPORTE =
  'id, inspeccion_id, servicio_id, version, estado, generado_por, motivo_manual, analisis_parcial, reclamado_at, intentos, lotes_completados, llamadas, tokens, ' +
  'proveedor, modelo, version_prompt, hash_respuesta, revisado_por, revisado_at, enviado_at, respondido_por, respondido_at, con_correcciones, comentario_cliente, ' +
  'ronda, escalado_at, visto_conductor_at, created_at';
const COLUMNAS_HALLAZGO =
  'id, reporte_id, foto_id, tipo, zona_x, zona_y, zona_ancho, zona_alto, confianza, origen, estado, descripcion, comentario, no_coincide, comentario_cliente, autor_id';
const COLUMNAS_FOTO = 'id, inspeccion_id, angulo, foto_url, estado';

// PostgREST devuelve hasta 1 000 filas por consulta: la suma del mes se pide por páginas.
const TAMANO_PAGINA = 1000;
const MAX_PAGINAS = 100;
// Los barridos nunca traen más de esto de una vez.
const MAX_BARRIDO = 200;

const MOTIVOS: readonly string[] = ['ia_apagada', 'fallo_proveedor', 'tiempo_agotado', 'tope_excedido', 'salida_invalida', 'ajuste_discrepancia'];
const ESTADOS_HALLAZGO: readonly string[] = ['propuesto', 'confirmado', 'descartado', 'agregado_a_mano'];
const ORIGENES: readonly string[] = ['ia', 'conductor', 'cliente'];

type Json = Record<string, unknown>;
const esObjeto = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const roto = () => new ErrorReporte('NO_DISPONIBLE'); // una respuesta con una forma que no esperamos: 503, no un TypeError
const noExiste = () => new ErrorReporte('REPORTE_NO_ENCONTRADO');

function texto(v: unknown): string {
  if (typeof v !== 'string') throw roto();
  return v;
}
const textoONulo = (v: unknown): string | null => (typeof v === 'string' ? v : null);
function numero(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw roto();
  return v;
}
const numeroONulo = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const fecha = (v: unknown): Date => {
  const d = typeof v === 'string' ? new Date(v) : null;
  if (!d || Number.isNaN(d.getTime())) throw roto();
  return d;
};
const fechaONula = (v: unknown): Date | null => (v === null || v === undefined ? null : fecha(v));

function leerReporte(fila: unknown): ReporteRegistro {
  if (!esObjeto(fila)) throw roto();
  const estado = texto(fila.estado);
  const generadoPor = texto(fila.generado_por);
  const motivo = textoONulo(fila.motivo_manual);
  if (!(ESTADOS_REPORTE as readonly string[]).includes(estado)) throw roto();
  if (generadoPor !== 'ia' && generadoPor !== 'manual') throw roto();
  if (motivo !== null && !MOTIVOS.includes(motivo)) throw roto();
  return {
    id: texto(fila.id),
    inspeccionId: texto(fila.inspeccion_id),
    servicioId: texto(fila.servicio_id),
    version: numero(fila.version),
    estado: estado as EstadoReporte,
    generadoPor: generadoPor as GeneradoPor,
    motivoManual: motivo as MotivoManual | null,
    analisisParcial: fila.analisis_parcial === true,
    reclamadoAt: fechaONula(fila.reclamado_at),
    intentos: numero(fila.intentos),
    lotesCompletados: numero(fila.lotes_completados),
    llamadas: numero(fila.llamadas),
    tokens: numero(fila.tokens),
    proveedor: textoONulo(fila.proveedor),
    modelo: textoONulo(fila.modelo),
    versionPrompt: textoONulo(fila.version_prompt),
    hashRespuesta: textoONulo(fila.hash_respuesta),
    revisadoPor: textoONulo(fila.revisado_por),
    revisadoAt: fechaONula(fila.revisado_at),
    enviadoAt: fechaONula(fila.enviado_at),
    respondidoPor: textoONulo(fila.respondido_por),
    respondidoAt: fechaONula(fila.respondido_at),
    conCorrecciones: typeof fila.con_correcciones === 'boolean' ? fila.con_correcciones : null,
    comentarioCliente: textoONulo(fila.comentario_cliente),
    ronda: numero(fila.ronda),
    escaladoAt: fechaONula(fila.escalado_at),
    vistoConductorAt: fechaONula(fila.visto_conductor_at),
    createdAt: fecha(fila.created_at),
  };
}

function leerHallazgo(fila: unknown): HallazgoRegistro {
  if (!esObjeto(fila)) throw roto();
  const tipo = texto(fila.tipo);
  const origen = texto(fila.origen);
  const estado = texto(fila.estado);
  if (!esTipoDano(tipo) || !ORIGENES.includes(origen) || !ESTADOS_HALLAZGO.includes(estado)) throw roto();
  if (typeof fila.no_coincide !== 'boolean') throw roto();
  if (fila.confianza !== null && fila.confianza !== undefined && typeof fila.confianza !== 'number') throw roto();
  const [x, y, ancho, alto] = [fila.zona_x, fila.zona_y, fila.zona_ancho, fila.zona_alto].map(numeroONulo);
  const zona: ZonaAproximada | null = x !== null && y !== null && ancho !== null && alto !== null ? { x: x!, y: y!, ancho: ancho!, alto: alto! } : null;
  return {
    id: texto(fila.id),
    reporteId: texto(fila.reporte_id),
    fotoId: texto(fila.foto_id),
    tipo,
    zona,
    confianza: numeroONulo(fila.confianza),
    origen: origen as OrigenHallazgo,
    estado: estado as EstadoHallazgo,
    descripcion: textoONulo(fila.descripcion),
    comentario: textoONulo(fila.comentario),
    noCoincide: fila.no_coincide,
    comentarioCliente: textoONulo(fila.comentario_cliente),
    autorId: textoONulo(fila.autor_id),
  };
}

function leerFoto(fila: unknown): FotoDeInspeccion {
  if (!esObjeto(fila)) throw roto();
  return { id: texto(fila.id), inspeccionId: texto(fila.inspeccion_id), angulo: texto(fila.angulo), ruta: texto(fila.foto_url), estado: texto(fila.estado) };
}

function leerInspeccion(fila: unknown): InspeccionParaReporte {
  if (!esObjeto(fila) || (fila.estado !== 'en_curso' && fila.estado !== 'cerrada')) throw roto();
  return { id: texto(fila.id), servicioId: texto(fila.servicio_id), estado: fila.estado };
}

// Las 4 columnas de la zona (todas o ninguna, como el CHECK de la base).
const columnasDeZona = (zona: ZonaAproximada | null) => ({
  zona_x: zona?.x ?? null,
  zona_y: zona?.y ?? null,
  zona_ancho: zona?.ancho ?? null,
  zona_alto: zona?.alto ?? null,
});

const estadoDeReporte = (v: unknown): EstadoReporte => {
  const e = texto(v);
  if (!(ESTADOS_REPORTE as readonly string[]).includes(e)) throw roto();
  return e as EstadoReporte;
};

// Crea el cliente de Supabase con la llave de servicio del entorno. Sin sesión: es una llave de servidor, no una persona.
export function crearClienteAdmin(config: ConfigService): SupabaseClient {
  return createClient(config.getOrThrow<string>('SUPABASE_URL'), config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export class SupabaseReportesRepositorio extends ReportesRepositorio {
  constructor(
    private readonly admin: SupabaseClient,
    // La hora del SERVIDOR.
    private readonly ahora: () => Date = () => new Date(),
    private readonly logger: Pick<Logger, 'error'> = new Logger(SupabaseReportesRepositorio.name),
  ) {
    super();
  }

  // Traduce el error de la base y lo lanza. Solo se registra lo que no se reconoce (503): la operación y el código.
  private fallar(operacion: string, error: unknown): never {
    const traducido = traducirErrorBase(error);
    if (traducido.code === 'NO_DISPONIBLE') {
      const codigo = esObjeto(error) && typeof error.code === 'string' ? error.code : 'sin código';
      this.logger.error(`Reportes: ${operacion} falló (código ${codigo})`);
    }
    throw traducido;
  }

  // --- Lecturas de lo que ya existe (HU13) ---
  async obtenerServicio(servicioId: string): Promise<ServicioParaReporte | null> {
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
    return { id: data.id, estado: data.estado, conductorUserId, clienteUserId };
  }

  async obtenerInspeccionInicial(servicioId: string): Promise<InspeccionParaReporte | null> {
    const { data, error } = await this.admin.from('inspecciones').select('id, servicio_id, estado').eq('servicio_id', servicioId).eq('tipo', 'inicial').maybeSingle();
    if (error) this.fallar('obtenerInspeccionInicial', error);
    return data ? leerInspeccion(data) : null;
  }

  async listarFotosConfirmadas(inspeccionId: string): Promise<FotoDeInspeccion[]> {
    const { data, error } = await this.admin
      .from('inspeccion_fotos')
      .select(COLUMNAS_FOTO)
      .eq('inspeccion_id', inspeccionId)
      .eq('estado', 'confirmada')
      .order('created_at', { ascending: true });
    if (error) this.fallar('listarFotosConfirmadas', error);
    return Array.isArray(data) ? data.map(leerFoto) : [];
  }

  async obtenerFoto(fotoId: string): Promise<FotoDeInspeccion | null> {
    const { data, error } = await this.admin.from('inspeccion_fotos').select(COLUMNAS_FOTO).eq('id', fotoId).maybeSingle();
    if (error) this.fallar('obtenerFoto', error);
    return data ? leerFoto(data) : null;
  }

  // --- Lecturas del reporte ---
  async obtenerReporte(reporteId: string): Promise<ReporteRegistro | null> {
    const { data, error } = await this.admin.from('reportes_estado_inicial').select(COLUMNAS_REPORTE).eq('id', reporteId).maybeSingle();
    if (error) this.fallar('obtenerReporte', error);
    return data ? leerReporte(data) : null;
  }

  async obtenerReporteVigente(servicioId: string): Promise<ReporteRegistro | null> {
    const { data, error } = await this.admin
      .from('reportes_estado_inicial')
      .select(COLUMNAS_REPORTE)
      .eq('servicio_id', servicioId)
      .neq('estado', 'reemplazado')
      .order('version', { ascending: false })
      .limit(1);
    if (error) this.fallar('obtenerReporteVigente', error);
    return Array.isArray(data) && data.length > 0 ? leerReporte(data[0]) : null;
  }

  async listarReportesDeInspeccion(inspeccionId: string): Promise<ReporteRegistro[]> {
    const { data, error } = await this.admin
      .from('reportes_estado_inicial')
      .select(COLUMNAS_REPORTE)
      .eq('inspeccion_id', inspeccionId)
      .order('version', { ascending: true });
    if (error) this.fallar('listarReportesDeInspeccion', error);
    return Array.isArray(data) ? data.map(leerReporte) : [];
  }

  async listarHallazgos(reporteId: string): Promise<HallazgoRegistro[]> {
    const { data, error } = await this.admin
      .from('reporte_hallazgos')
      .select(COLUMNAS_HALLAZGO)
      .eq('reporte_id', reporteId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true });
    if (error) this.fallar('listarHallazgos', error);
    return Array.isArray(data) ? data.map(leerHallazgo) : [];
  }

  async obtenerHallazgo(hallazgoId: string): Promise<HallazgoRegistro | null> {
    const { data, error } = await this.admin.from('reporte_hallazgos').select(COLUMNAS_HALLAZGO).eq('id', hallazgoId).maybeSingle();
    if (error) this.fallar('obtenerHallazgo', error);
    return data ? leerHallazgo(data) : null;
  }

  // El id de la fila de clientes / conductores de una persona (o null si esa persona no tiene ese perfil).
  private async perfilDe(tabla: 'clientes' | 'conductores', userId: string, operacion: string): Promise<string | null> {
    const { data, error } = await this.admin.from(tabla).select('id').eq('user_id', userId).maybeSingle();
    if (error) this.fallar(operacion, error);
    return esObjeto(data) && typeof data.id === 'string' ? data.id : null;
  }

  async listarPendientesCliente(clienteUserId: string): Promise<PendienteCliente[]> {
    const clienteId = await this.perfilDe('clientes', clienteUserId, 'listarPendientesCliente');
    if (!clienteId) return [];
    // La unión con servicios filtra en la base (una lista enorme de ids no cabe en la URL).
    const { data, error } = await this.admin
      .from('reportes_estado_inicial')
      .select('id, servicio_id, version, enviado_at, servicios!inner(cliente_id)')
      .eq('estado', 'enviado_cliente')
      .eq('servicios.cliente_id', clienteId)
      .order('enviado_at', { ascending: true });
    if (error) this.fallar('listarPendientesCliente', error);
    return Array.isArray(data)
      ? data.map((f) => {
          if (!esObjeto(f)) throw roto();
          return { servicioId: texto(f.servicio_id), reporteId: texto(f.id), version: numero(f.version), enviadoAt: fecha(f.enviado_at) };
        })
      : [];
  }

  async listarAvisosConductor(conductorUserId: string): Promise<AvisoConductor[]> {
    const conductorId = await this.perfilDe('conductores', conductorUserId, 'listarAvisosConductor');
    if (!conductorId) return [];
    const { data, error } = await this.admin
      .from('reportes_estado_inicial')
      .select('id, servicio_id, version, estado, con_correcciones, respondido_at, escalado_at, servicios!inner(conductor_id)')
      .in('estado', ['aceptado', 'con_discrepancia'])
      .not('respondido_at', 'is', null)
      .is('visto_conductor_at', null)
      .eq('servicios.conductor_id', conductorId)
      .order('respondido_at', { ascending: true });
    if (error) this.fallar('listarAvisosConductor', error);
    return Array.isArray(data)
      ? data.map((f) => {
          if (!esObjeto(f) || (f.estado !== 'aceptado' && f.estado !== 'con_discrepancia')) throw roto();
          return {
            servicioId: texto(f.servicio_id),
            reporteId: texto(f.id),
            version: numero(f.version),
            estado: f.estado,
            conCorrecciones: f.con_correcciones === true,
            respondidoAt: fecha(f.respondido_at),
            escalado: f.escalado_at !== null && f.escalado_at !== undefined,
          };
        })
      : [];
  }

  async listarGenerandoReclamables(leaseSegundos: number): Promise<string[]> {
    const corte = new Date(this.ahora().getTime() - leaseSegundos * 1000).toISOString();
    const { data, error } = await this.admin
      .from('reportes_estado_inicial')
      .select('id')
      .eq('estado', 'generando')
      .or(`reclamado_at.is.null,reclamado_at.lt.${corte}`)
      .limit(MAX_BARRIDO);
    if (error) this.fallar('listarGenerandoReclamables', error);
    return Array.isArray(data) ? data.flatMap((f) => (esObjeto(f) && typeof f.id === 'string' ? [f.id] : [])) : [];
  }

  async sumarTokensDelMes(): Promise<number> {
    const ahora = this.ahora();
    const inicioDeMes = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), 1)).toISOString();
    let suma = 0;
    for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
      const desde = pagina * TAMANO_PAGINA;
      const { data, error } = await this.admin.from('reportes_estado_inicial').select('tokens').gte('created_at', inicioDeMes).range(desde, desde + TAMANO_PAGINA - 1);
      if (error) this.fallar('sumarTokensDelMes', error);
      const filas = Array.isArray(data) ? data : [];
      for (const f of filas) if (esObjeto(f) && typeof f.tokens === 'number' && Number.isFinite(f.tokens) && f.tokens >= 0) suma += f.tokens;
      if (filas.length < TAMANO_PAGINA) break;
    }
    return suma;
  }

  // --- Escrituras por funciones de la base ---
  async crearReporte(inspeccionId: string, iaActiva: boolean): Promise<{ reporte: ReporteRegistro; creado: boolean }> {
    const { data, error } = await this.admin.rpc('hu15_crear_reporte', { p_inspeccion_id: inspeccionId, p_ia_activa: iaActiva });
    if (error) this.fallar('crearReporte', error);
    if (!esObjeto(data) || typeof data.id !== 'string' || typeof data.creado !== 'boolean') throw roto();
    const reporte = await this.obtenerReporte(data.id);
    if (!reporte) throw roto();
    return { reporte, creado: data.creado };
  }

  async reclamarReporte(reporteId: string, maxIntentos: number, leaseSegundos: number): Promise<ResultadoReclamo> {
    const { data, error } = await this.admin.rpc('hu15_reclamar_reporte', { p_reporte_id: reporteId, p_max_intentos: maxIntentos, p_lease_segundos: leaseSegundos });
    if (error) this.fallar('reclamarReporte', error);
    if (!esObjeto(data) || typeof data.reclamado !== 'boolean') throw roto();
    if (data.reclamado) return { reclamado: true, intentos: numero(data.intentos) };
    return { reclamado: false, estado: estadoDeReporte(data.estado) };
  }

  async liberarReclamo(reporteId: string): Promise<void> {
    const { error } = await this.admin.from('reportes_estado_inicial').update({ reclamado_at: null }).eq('id', reporteId).eq('estado', 'generando');
    if (error) this.fallar('liberarReclamo', error);
  }

  async agregarHallazgosIa(reporteId: string, hallazgos: HallazgoIaNuevo[], consumo: ConsumoDeLote): Promise<{ insertados: number }> {
    const { data, error } = await this.admin.rpc('hu15_agregar_hallazgos_ia', {
      p_reporte_id: reporteId,
      p_hallazgos: hallazgos.map((h) => ({
        foto_id: h.fotoId,
        tipo: h.tipo,
        ...columnasDeZona(h.zona),
        confianza: h.confianza,
        descripcion: h.descripcion,
      })),
      p_llamadas: consumo.llamadas,
      p_tokens: consumo.tokens,
      p_lotes: consumo.lotes,
    });
    if (error) this.fallar('agregarHallazgosIa', error);
    if (!esObjeto(data)) throw roto();
    return { insertados: numero(data.insertados) };
  }

  async terminarAnalisis(reporteId: string, datos: DatosFinAnalisis): Promise<ResultadoFinAnalisis> {
    const { data, error } = await this.admin.rpc('hu15_terminar_analisis', {
      p_reporte_id: reporteId,
      p_proveedor: datos.proveedor,
      p_modelo: datos.modelo,
      p_version_prompt: datos.versionPrompt,
      p_hash: datos.hash,
      p_motivo_manual: datos.motivoManual,
      p_parcial: datos.parcial,
    });
    if (error) this.fallar('terminarAnalisis', error);
    if (!esObjeto(data) || typeof data.repetida !== 'boolean') throw roto();
    return { estado: estadoDeReporte(data.estado), repetida: data.repetida };
  }

  async enviarReporte(reporteId: string, usuarioId: string): Promise<ResultadoEnvio> {
    const { data, error } = await this.admin.rpc('hu15_enviar_reporte', { p_reporte_id: reporteId, p_usuario: usuarioId });
    if (error) this.fallar('enviarReporte', error);
    if (!esObjeto(data) || typeof data.repetida !== 'boolean') throw roto();
    return { estado: estadoDeReporte(data.estado), repetida: data.repetida };
  }

  async responderReporte(reporteId: string, usuarioId: string, entrada: EntradaRespuesta): Promise<ResultadoRespuesta> {
    const { data, error } = await this.admin.rpc('hu15_responder_reporte', {
      p_reporte_id: reporteId,
      p_usuario: usuarioId,
      p_aceptar: entrada.aceptar,
      p_comentario: entrada.comentario,
      p_marcas: entrada.marcas.map((m) => ({ hallazgo_id: m.hallazgoId, no_coincide: m.noCoincide, comentario: m.comentario })),
      p_agregados: entrada.agregados.map((a) => ({ foto_id: a.fotoId, tipo: a.tipo, ...columnasDeZona(a.zona), comentario: a.comentario })),
      p_max_rondas: entrada.maxRondas,
    });
    if (error) this.fallar('responderReporte', error);
    if (!esObjeto(data) || (data.resultado !== 'aceptado' && data.resultado !== 'con_discrepancia') || typeof data.repetida !== 'boolean') throw roto();
    return { resultado: data.resultado, repetida: data.repetida, conCorrecciones: data.con_correcciones === true };
  }

  async ajustarReporte(reporteId: string, usuarioId: string): Promise<ResultadoAjuste> {
    const { data, error } = await this.admin.rpc('hu15_ajustar_reporte', { p_reporte_id: reporteId, p_usuario: usuarioId });
    if (error) this.fallar('ajustarReporte', error);
    if (!esObjeto(data) || typeof data.id !== 'string' || typeof data.repetida !== 'boolean') throw roto();
    return { reporteId: data.id, repetida: data.repetida };
  }

  // --- Escrituras directas (los triggers de la migración B hacen cumplir las reglas) ---
  async auditarHallazgo(hallazgoId: string, cambios: CambiosAuditoria): Promise<HallazgoRegistro> {
    const columnas: { estado?: string; comentario?: string | null } = {};
    if (cambios.estado !== undefined) columnas.estado = cambios.estado;
    if (cambios.comentario !== undefined) columnas.comentario = cambios.comentario;
    if (Object.keys(columnas).length === 0) throw new ErrorReporte('DATOS_INVALIDOS');
    const { data, error } = await this.admin.from('reporte_hallazgos').update(columnas).eq('id', hallazgoId).select(COLUMNAS_HALLAZGO).maybeSingle();
    if (error) this.fallar('auditarHallazgo', error);
    if (!data) throw noExiste();
    return leerHallazgo(data);
  }

  async agregarHallazgoManual(reporteId: string, entrada: EntradaHallazgoManual): Promise<HallazgoRegistro> {
    const { data, error } = await this.admin
      .from('reporte_hallazgos')
      .insert({
        reporte_id: reporteId,
        foto_id: entrada.fotoId,
        tipo: entrada.tipo,
        ...columnasDeZona(entrada.zona),
        origen: 'conductor',
        estado: 'agregado_a_mano',
        comentario: entrada.comentario,
        autor_id: entrada.autorId,
      })
      .select(COLUMNAS_HALLAZGO)
      .single();
    if (error) this.fallar('agregarHallazgoManual', error);
    return leerHallazgo(data);
  }

  async marcarVisto(reporteId: string): Promise<void> {
    const { data, error } = await this.admin
      .from('reportes_estado_inicial')
      .update({ visto_conductor_at: this.ahora().toISOString() })
      .eq('id', reporteId)
      .select('id')
      .maybeSingle();
    if (error) this.fallar('marcarVisto', error);
    if (!data) throw noExiste();
  }
}
