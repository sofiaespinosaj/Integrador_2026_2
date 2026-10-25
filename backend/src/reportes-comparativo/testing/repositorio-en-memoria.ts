import {
  ComparativosRepositorio,
  type AccionAuditoria,
  type AnguloRegistro,
  type Consumo,
  type DatosFinAnalisis,
  type DecisionCliente,
  type DiferenciaIaNueva,
  type DiferenciaRegistro,
  type MarcaAngulo,
  type MarcaCliente,
  type MetricasAdmin,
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
import { ErrorComparativo } from '../application/errores-comparativo.js';
import { categoriaDe, esCambio, esVigente, type Categoria, type EstadoDiferencia, type ResultadoAngulo } from '../domain/clasificacion.js';
import { esBorrador, type EstadoComparativo } from '../domain/estados.js';
import { porcentajeDe } from '../domain/porcentaje.js';
import { esTipoDano, type TipoDano } from '../../reportes-inicial/domain/tipos-dano.js';

// HU19 · T28 — Repositorio EN MEMORIA para las pruebas de los casos de uso: replica, a propósito y sin la base, las reglas de las funciones hu19_* (mismos
// errores, mismo orden de comprobaciones) para que los casos de uso se prueben contra el comportamiento real. Lo que la base garantiza con triggers
// (inmutabilidad, horas) aquí se respeta por construcción. Se siembra con `sembrar(...)`; las horas salen de un reloj inyectable.

export interface SemillaAngulo {
  angulo: string;
  resultado: ResultadoAngulo;
  excepcionMotivo?: string;
}

export interface SemillaHallazgoInicial {
  id: string;
  angulo: string;
  tipo: TipoDano;
  noCoincide?: boolean;
}

export interface SemillaServicio {
  id: string;
  estado?: string;
  clienteId?: string;
  conductorUserId?: string | null;
  clienteUserId?: string | null;
  finalCerrada?: boolean;
  angulos?: SemillaAngulo[];
  // Hallazgos del reporte inicial ACEPTADO. Sin ninguno ni `reporteInicialAceptado`, el servicio no tiene reporte inicial aceptado (bypass del administrador).
  reporteInicialAceptado?: boolean;
  hallazgosIniciales?: SemillaHallazgoInicial[];
}

interface Estado {
  semilla: Required<Omit<SemillaServicio, 'hallazgosIniciales'>> & { hallazgosIniciales: SemillaHallazgoInicial[] };
}

const H1908 = () => new ErrorComparativo('REPORTE_NO_ENCONTRADO');
const H1903 = () => new ErrorComparativo('REPORTE_NO_ADMITE_CAMBIOS');
const H1909 = () => new ErrorComparativo('ANGULO_NO_CORRESPONDE');

export class RepositorioComparativosEnMemoria extends ComparativosRepositorio {
  private readonly servicios = new Map<string, Estado>();
  private readonly reportes = new Map<string, ReporteRegistro & { reclamadoEn: Date | null }>();
  private readonly angulos = new Map<string, AnguloRegistro & { marcadoPor: string | null }>();
  private readonly diferencias = new Map<string, DiferenciaRegistro>();
  private secuencia = 0;
  // Usuarios que existen en la tabla de administradores (para hu19_resolver_desacuerdo).
  private readonly administradores = new Set<string>();
  // Última entrada a «vehiculo_entregado» del historial de cada servicio (rol y si llevó motivo).
  private readonly entregas = new Map<string, { rol: string | null; conMotivo: boolean; at: Date }>();
  // Para comprobar que ninguna operación de lectura creó nada (la lectura no crea el reporte).
  readonly llamadasDeCreacion: string[] = [];

  constructor(private readonly ahora: () => Date = () => new Date()) {
    super();
  }

  private id(prefijo: string): string {
    this.secuencia += 1;
    return `${prefijo}-${String(this.secuencia).padStart(4, '0')}`;
  }

  // Las diferencias de la base tienen id UUID (los casos de uso del cliente lo exigen en las marcas): se imita su forma.
  private uuid(): string {
    this.secuencia += 1;
    return `00000000-0000-4000-8000-${String(this.secuencia).padStart(12, '0')}`;
  }

  sembrar(s: SemillaServicio): void {
    this.servicios.set(s.id, {
      semilla: {
        id: s.id,
        estado: s.estado ?? 'en_camino_regreso',
        clienteId: s.clienteId ?? `cliente-de-${s.id}`,
        conductorUserId: s.conductorUserId === undefined ? `conductor-de-${s.id}` : s.conductorUserId,
        clienteUserId: s.clienteUserId === undefined ? `usuario-cliente-de-${s.id}` : s.clienteUserId,
        finalCerrada: s.finalCerrada ?? true,
        angulos: s.angulos ?? [],
        reporteInicialAceptado: s.reporteInicialAceptado ?? (s.hallazgosIniciales !== undefined && s.hallazgosIniciales.length > 0),
        hallazgosIniciales: s.hallazgosIniciales ?? [],
      },
    });
  }

  sembrarAdministrador(userId: string): void {
    this.administradores.add(userId);
  }

  // El servicio pasa a «vehiculo_entregado» y queda su entrada en el historial (como lo hace el motor de estados de HU09).
  registrarEntrega(servicioId: string, quien: { rol: string | null; conMotivo?: boolean }): void {
    this.moverServicio(servicioId, 'vehiculo_entregado');
    this.entregas.set(servicioId, { rol: quien.rol, conMotivo: quien.conMotivo === true, at: this.ahora() });
  }

  // Cambia el estado del servicio de prueba (p. ej. a vehiculo_entregado).
  moverServicio(id: string, estado: string): void {
    const e = this.servicios.get(id);
    if (e) e.semilla.estado = estado;
  }

  // --- Lecturas ---
  async obtenerServicio(servicioId: string): Promise<ServicioParaComparativo | null> {
    const e = this.servicios.get(servicioId);
    if (!e) return null;
    const { id, estado, clienteId, conductorUserId, clienteUserId } = e.semilla;
    return { id, estado, clienteId, conductorUserId, clienteUserId };
  }

  async obtenerReporteDeServicio(servicioId: string): Promise<ReporteRegistro | null> {
    const r = [...this.reportes.values()].find((x) => x.servicioId === servicioId);
    return r ? { ...r } : null;
  }

  async obtenerReporte(reporteId: string): Promise<ReporteRegistro | null> {
    const r = this.reportes.get(reporteId);
    return r ? { ...r } : null;
  }

  async listarAngulos(reporteId: string): Promise<AnguloRegistro[]> {
    return [...this.angulos.values()].filter((a) => a.reporteId === reporteId).sort((a, b) => a.angulo.localeCompare(b.angulo)).map((a) => ({ ...a }));
  }

  async listarDiferencias(reporteId: string): Promise<DiferenciaRegistro[]> {
    return [...this.diferencias.values()].filter((d) => d.reporteId === reporteId).map((d) => ({ ...d }));
  }

  async sugerirPreexistentes(reporteId: string): Promise<PreexistenteSugerido[]> {
    const r = this.reportes.get(reporteId);
    if (!r || r.reporteInicialId === null) return [];
    const e = this.servicios.get(r.servicioId)!;
    const comparables = new Set([...this.angulos.values()].filter((a) => a.reporteId === reporteId && a.resultado === 'comparable').map((a) => a.angulo));
    return e.semilla.hallazgosIniciales
      .filter((h) => comparables.has(h.angulo))
      .map((h) => ({ angulo: h.angulo, hallazgoId: h.id, tipo: h.tipo, noCoincide: h.noCoincide === true }));
  }

  async paresDelReporte(reporteId: string): Promise<ParDeFotos[]> {
    return [...this.angulos.values()]
      .filter((a) => a.reporteId === reporteId && a.resultado === 'comparable')
      .map((a) => ({ angulo: a.angulo, fotoInicialId: a.fotoInicialId!, fotoFinalId: a.fotoFinalId!, rutaInicial: `ruta/${a.fotoInicialId}.jpg`, rutaFinal: `ruta/${a.fotoFinalId}.jpg` }));
  }

  async rutaDeFotoDelReporte(reporteId: string, fotoId: string): Promise<string | null> {
    const hay = [...this.angulos.values()].some((a) => a.reporteId === reporteId && (a.fotoInicialId === fotoId || a.fotoFinalId === fotoId));
    return hay ? `ruta/${fotoId}.jpg` : null;
  }

  async pendientesDeCreacion(limite: number): Promise<Array<{ servicioId: string; clienteId: string }>> {
    return [...this.servicios.values()]
      .filter((e) => e.semilla.estado === 'en_camino_regreso' && e.semilla.finalCerrada && ![...this.reportes.values()].some((r) => r.servicioId === e.semilla.id))
      .slice(0, limite)
      .map((e) => ({ servicioId: e.semilla.id, clienteId: e.semilla.clienteId }));
  }

  async listarGenerandoReclamables(leaseSegundos: number): Promise<string[]> {
    const corte = this.ahora().getTime() - leaseSegundos * 1000;
    return [...this.reportes.values()].filter((r) => r.estado === 'generando' && (r.reclamadoEn === null || r.reclamadoEn.getTime() < corte)).map((r) => r.id);
  }

  // --- Escrituras (réplica de las funciones hu19_*) ---
  async crearReporte(servicioId: string, angulos: readonly string[], iaActiva: boolean): Promise<ResultadoCreacion> {
    this.llamadasDeCreacion.push(servicioId);
    const existente = [...this.reportes.values()].find((r) => r.servicioId === servicioId);
    if (existente) return { reporteId: existente.id, creado: false, sinComparacion: false };
    const e = this.servicios.get(servicioId);
    if (!e) throw H1908();
    if (e.semilla.estado !== 'en_camino_regreso') throw new ErrorComparativo('ESTADO_SERVICIO_INVALIDO');
    const filas = angulos.map((a) => e.semilla.angulos.find((x) => x.angulo === a)).filter((x): x is SemillaAngulo => x !== undefined);
    if (!e.semilla.finalCerrada || filas.length === 0) return { reporteId: null, creado: false, sinComparacion: true };

    const ia = iaActiva && filas.some((f) => f.resultado === 'comparable');
    const conBase = e.semilla.reporteInicialAceptado;
    const reporte: ReporteRegistro & { reclamadoEn: Date | null } = {
      id: this.id('rep'), servicioId, estado: ia ? 'generando' : 'borrador_manual', generadoPor: ia ? 'ia' : 'manual', motivoManual: ia ? null : 'ia_apagada',
      analisisParcial: false, sinBasePreexistentes: !conBase, reporteInicialId: conBase ? `rep-inicial-de-${servicioId}` : null, intentos: 0, llamadas: 0, tokens: 0,
      proveedor: null, modelo: null, versionPrompt: null, angulosExigidos: null, angulosComparables: null, angulosConCambios: null, porcentajeIa: null, porcentajeFinal: null,
      confirmadoAt: null, respondidoAt: null, conObservaciones: null, comentarioCliente: null, escaladoAt: null, resueltoAt: null, motivoResolucion: null,
      createdAt: this.ahora(), reclamadoEn: null,
    };
    this.reportes.set(reporte.id, reporte);
    for (const f of filas) {
      const a = this.id('ang');
      const comparable = f.resultado === 'comparable';
      this.angulos.set(a, {
        id: a, reporteId: reporte.id, angulo: f.angulo, resultado: f.resultado, fotoInicialId: f.resultado === 'sin_base_inicial' ? null : `foto-i-${f.angulo}`,
        fotoFinalId: f.resultado === 'no_comparable' ? null : `foto-f-${f.angulo}`, excepcionMotivo: f.excepcionMotivo ?? null,
        estadoIa: ia && comparable ? 'pendiente' : 'no_aplica', marca: 'pendiente', marcadoAt: null, marcadoPor: null,
      });
    }
    return { reporteId: reporte.id, creado: true, sinComparacion: false };
  }

  async reclamarReporte(reporteId: string, maxIntentos: number, leaseSegundos: number): Promise<ResultadoReclamo> {
    const r = this.reportes.get(reporteId);
    if (!r) throw H1908();
    const vencido = r.reclamadoEn === null || r.reclamadoEn.getTime() < this.ahora().getTime() - leaseSegundos * 1000;
    if (r.estado === 'generando' && r.intentos < maxIntentos && vencido) {
      r.intentos += 1;
      r.reclamadoEn = this.ahora();
      return { reclamado: true, intentos: r.intentos };
    }
    if (r.estado === 'generando' && r.intentos >= maxIntentos && vencido) {
      r.estado = 'borrador_manual';
      r.generadoPor = 'manual';
      r.motivoManual = 'fallo_proveedor';
      r.analisisParcial = [...this.diferencias.values()].some((d) => d.reporteId === reporteId);
    }
    return { reclamado: false, estado: r.estado };
  }

  async liberarReclamo(reporteId: string): Promise<void> {
    const r = this.reportes.get(reporteId);
    if (r && r.estado === 'generando') r.reclamadoEn = null;
  }

  private generando(reporteId: string) {
    const r = this.reportes.get(reporteId);
    if (!r) throw H1908();
    if (r.estado !== 'generando') throw H1903();
    return r;
  }

  async sumarConsumo(reporteId: string, consumo: Consumo): Promise<void> {
    const r = this.generando(reporteId);
    r.llamadas += Math.max(consumo.llamadas, 0);
    r.tokens += Math.max(consumo.tokens, 0);
  }

  private anguloComparable(reporteId: string, angulo: string) {
    const a = [...this.angulos.values()].find((x) => x.reporteId === reporteId && x.angulo === angulo);
    if (!a || a.resultado !== 'comparable') throw H1909();
    return a;
  }

  async registrarAngulo(reporteId: string, angulo: string, diferencias: readonly DiferenciaIaNueva[], consumo: Consumo, _hash: string): Promise<{ repetido: boolean }> {
    const r = this.generando(reporteId);
    const a = this.anguloComparable(reporteId, angulo);
    if (a.estadoIa === 'analizado') return { repetido: true };
    for (const d of diferencias) {
      const id = this.uuid();
      this.diferencias.set(id, {
        id, reporteId, anguloId: a.id, origen: 'ia', tipoIa: d.tipo, confianza: d.confianza, descripcionIa: d.descripcion, estado: 'propuesta', tipoFinal: null,
        hallazgoInicialId: null, categoria: null, comentarioConductor: null, corregidoPor: null, corregidoAt: null, marcaCliente: false, comentarioCliente: null,
      });
    }
    a.estadoIa = 'analizado';
    r.llamadas += consumo.llamadas;
    r.tokens += consumo.tokens;
    return { repetido: false };
  }

  async fallarAngulo(reporteId: string, angulo: string, consumo: Consumo): Promise<void> {
    const r = this.generando(reporteId);
    const a = [...this.angulos.values()].find((x) => x.reporteId === reporteId && x.angulo === angulo && x.resultado === 'comparable' && x.estadoIa !== 'analizado');
    if (!a) throw H1909();
    a.estadoIa = 'fallido';
    r.llamadas += consumo.llamadas;
    r.tokens += consumo.tokens;
  }

  async terminarAnalisis(reporteId: string, datos: DatosFinAnalisis): Promise<{ estado: EstadoComparativo; repetida: boolean }> {
    const r = this.reportes.get(reporteId);
    if (!r) throw H1908();
    if (r.estado !== 'generando') return { estado: r.estado, repetida: true };
    const comparables = [...this.angulos.values()].filter((a) => a.reporteId === reporteId && a.resultado === 'comparable');
    const analizados = comparables.filter((a) => a.estadoIa === 'analizado').length;
    const sinAnalizar = comparables.filter((a) => a.estadoIa === 'pendiente' || a.estadoIa === 'fallido').length;
    const manual = datos.motivoManual ?? (analizados === 0 ? 'fallo_proveedor' : null);
    for (const a of comparables) if (a.estadoIa === 'pendiente') a.estadoIa = 'fallido';
    r.proveedor = datos.proveedor;
    r.modelo = datos.modelo;
    r.versionPrompt = datos.versionPrompt;
    if (manual !== null) {
      r.estado = 'borrador_manual';
      r.generadoPor = 'manual';
      r.motivoManual = manual;
      r.analisisParcial = analizados > 0;
      return { estado: 'borrador_manual', repetida: false };
    }
    const conIa = comparables.filter((a) => [...this.diferencias.values()].some((d) => d.anguloId === a.id && d.origen === 'ia')).length;
    r.estado = 'borrador_ia';
    r.analisisParcial = sinAnalizar > 0;
    r.porcentajeIa = porcentajeDe(comparables.length, conIa);
    return { estado: 'borrador_ia', repetida: false };
  }

  // La base repite siempre estas dos comprobaciones: el usuario debe ser el conductor ASIGNADO (si no, «no existe») y el reporte debe ser un borrador.
  private borradorDelConductor(reporteId: string, usuarioId: string | null) {
    const r = this.reportes.get(reporteId);
    if (!r || usuarioId === null || this.servicios.get(r.servicioId)?.semilla.conductorUserId !== usuarioId) throw H1908();
    return r;
  }

  private exigirBorrador(r: ReporteRegistro): void {
    if (!esBorrador(r.estado)) throw H1903();
  }

  private enlazable(r: ReporteRegistro, angulo: string, hallazgoId: string): boolean {
    if (r.reporteInicialId === null) return false;
    return this.servicios.get(r.servicioId)!.semilla.hallazgosIniciales.some((h) => h.id === hallazgoId && h.angulo === angulo);
  }

  private recalcularMarca(anguloId: string, usuarioId: string): MarcaAngulo {
    const a = this.angulos.get(anguloId)!;
    const hay = [...this.diferencias.values()].some((d) => d.anguloId === anguloId && esVigente(d.estado));
    if (hay && a.marca !== 'con_diferencias') {
      a.marca = 'con_diferencias';
      a.marcadoPor = usuarioId;
      a.marcadoAt = this.ahora();
    } else if (!hay && a.marca === 'con_diferencias') {
      a.marca = 'pendiente';
      a.marcadoPor = null;
      a.marcadoAt = null;
    }
    return a.marca;
  }

  async auditarDiferencia(
    diferenciaId: string,
    usuarioId: string,
    accion: AccionAuditoria,
    opciones: { tipoFinal?: TipoDano; hallazgoInicialId?: string | null; comentario?: string | null },
  ): Promise<ResultadoAuditoria> {
    const d = this.diferencias.get(diferenciaId);
    if (!d) throw H1908();
    const r = this.borradorDelConductor(d.reporteId, usuarioId);
    this.exigirBorrador(r);
    const ang = this.angulos.get(d.anguloId)!;

    let estado: EstadoDiferencia;
    let tipo: TipoDano | null;
    let enlace: string | null = opciones.hallazgoInicialId ?? null;
    switch (accion) {
      case 'confirmar':
        if (d.origen !== 'ia') throw H1903();
        estado = 'confirmada';
        tipo = d.tipoIa;
        break;
      case 'corregir':
        if (opciones.tipoFinal === undefined || !esTipoDano(opciones.tipoFinal)) throw H1903();
        tipo = opciones.tipoFinal;
        estado = d.origen === 'conductor' ? 'agregada_a_mano' : tipo === d.tipoIa ? 'confirmada' : 'corregida';
        break;
      case 'descartar':
        estado = 'descartada';
        tipo = d.origen === 'conductor' ? d.tipoFinal : null;
        enlace = null;
        break;
      case 'reabrir':
        estado = d.origen === 'conductor' ? 'agregada_a_mano' : 'propuesta';
        tipo = d.origen === 'conductor' ? d.tipoFinal : null;
        enlace = d.origen === 'conductor' ? d.hallazgoInicialId : null;
        break;
      default:
        throw H1903();
    }
    if (!esVigente(estado)) enlace = null;
    if (enlace !== null && !this.enlazable(r, ang.angulo, enlace)) throw H1909();
    const categoria: Categoria | null = esVigente(estado) ? categoriaDe({ hallazgoInicialId: enlace, tipoFinal: tipo }) : null;

    d.estado = estado;
    d.tipoFinal = tipo;
    d.hallazgoInicialId = enlace;
    d.categoria = categoria;
    d.comentarioConductor = opciones.comentario === undefined || opciones.comentario === null ? d.comentarioConductor : opciones.comentario.trim() === '' ? null : opciones.comentario.trim();
    d.corregidoPor = usuarioId;
    d.corregidoAt = this.ahora();
    return { estado, categoria, marca: this.recalcularMarca(d.anguloId, usuarioId) };
  }

  async agregarDiferencia(
    reporteId: string,
    angulo: string,
    usuarioId: string,
    entrada: { tipo: TipoDano; hallazgoInicialId?: string | null; comentario?: string | null },
  ): Promise<{ id: string; categoria: Categoria }> {
    const r = this.borradorDelConductor(reporteId, usuarioId);
    this.exigirBorrador(r);
    const a = this.anguloComparable(reporteId, angulo);
    if (!esTipoDano(entrada.tipo)) throw H1903();
    const enlace = entrada.hallazgoInicialId ?? null;
    if (enlace !== null && !this.enlazable(r, angulo, enlace)) throw H1909();
    const categoria = categoriaDe({ hallazgoInicialId: enlace, tipoFinal: entrada.tipo })!;
    const id = this.uuid();
    this.diferencias.set(id, {
      id, reporteId, anguloId: a.id, origen: 'conductor', tipoIa: null, confianza: null, descripcionIa: null, estado: 'agregada_a_mano', tipoFinal: entrada.tipo,
      hallazgoInicialId: enlace, categoria, comentarioConductor: entrada.comentario?.trim() ? entrada.comentario.trim() : null, corregidoPor: usuarioId, corregidoAt: this.ahora(), marcaCliente: false,
      comentarioCliente: null,
    });
    this.recalcularMarca(a.id, usuarioId);
    return { id, categoria };
  }

  async marcarAngulo(reporteId: string, angulo: string, usuarioId: string, marca: 'igual' | 'pendiente'): Promise<{ marca: MarcaAngulo; repetida: boolean }> {
    const r = this.borradorDelConductor(reporteId, usuarioId);
    this.exigirBorrador(r);
    const a = this.anguloComparable(reporteId, angulo);
    if (a.marca === marca) return { marca: a.marca, repetida: true };
    const conDiferencias = [...this.diferencias.values()].some((d) => d.anguloId === a.id && (d.estado === 'propuesta' || esVigente(d.estado)));
    if (marca === 'igual' && conDiferencias) throw H1903();
    if (marca === 'pendiente' && a.marca === 'con_diferencias') throw H1903();
    a.marca = marca;
    a.marcadoPor = marca === 'igual' ? usuarioId : null;
    a.marcadoAt = marca === 'igual' ? this.ahora() : null;
    return { marca, repetida: false };
  }

  async marcarAngulosSinDiferencias(reporteId: string, usuarioId: string): Promise<{ marcados: number }> {
    const r = this.borradorDelConductor(reporteId, usuarioId);
    this.exigirBorrador(r);
    let marcados = 0;
    for (const a of this.angulos.values()) {
      if (a.reporteId !== reporteId || a.resultado !== 'comparable' || a.marca !== 'pendiente') continue;
      if ([...this.diferencias.values()].some((d) => d.anguloId === a.id && (d.estado === 'propuesta' || esVigente(d.estado)))) continue;
      a.marca = 'igual';
      a.marcadoPor = usuarioId;
      a.marcadoAt = this.ahora();
      marcados += 1;
    }
    return { marcados };
  }

  async confirmarReporte(reporteId: string, usuarioId: string): Promise<ResultadoConfirmacion> {
    const r = this.borradorDelConductor(reporteId, usuarioId);
    if (r.estado === 'confirmado_conductor') return { repetida: true, porcentaje: r.porcentajeFinal };
    this.exigirBorrador(r);
    const angulos = [...this.angulos.values()].filter((a) => a.reporteId === reporteId);
    const propuestas = [...this.diferencias.values()].filter((d) => d.reporteId === reporteId && d.estado === 'propuesta').length;
    const sinMarca = angulos.filter((a) => a.resultado === 'comparable' && a.marca === 'pendiente').map((a) => a.angulo).sort();
    if (propuestas > 0 || sinMarca.length > 0) throw new ErrorComparativo('QUEDAN_SIN_AUDITAR', { propuestas, angulosSinMarca: sinMarca });
    const comparables = angulos.filter((a) => a.resultado === 'comparable');
    const exigidos = angulos.filter((a) => a.resultado !== 'sin_base_inicial').length;
    const conCambios = comparables.filter((a) => [...this.diferencias.values()].some((d) => d.anguloId === a.id && esVigente(d.estado) && esCambio(d.categoria))).length;
    r.estado = 'confirmado_conductor';
    r.angulosExigidos = exigidos;
    r.angulosComparables = comparables.length;
    r.angulosConCambios = conCambios;
    r.porcentajeFinal = porcentajeDe(comparables.length, conCambios);
    r.confirmadoAt = this.ahora();
    return { repetida: false, porcentaje: r.porcentajeFinal, exigidos, comparables: comparables.length, conCambios };
  }

  // Replica hu19_responder_reporte (migración D).
  async responderReporte(reporteId: string, usuarioId: string, decision: DecisionCliente, comentario: string | null, marcas: readonly MarcaCliente[]): Promise<ResultadoRespuesta> {
    const r = this.reportes.get(reporteId);
    const servicio = r ? this.servicios.get(r.servicioId) : undefined;
    if (!r || !servicio || !usuarioId || servicio.semilla.clienteUserId !== usuarioId) throw H1908();
    if (decision !== 'validar' && decision !== 'desacuerdo') throw H1903();
    // El cliente no ve borradores ni reportes en generación: para él no existen todavía.
    if (r.estado === 'generando' || esBorrador(r.estado)) throw H1908();
    const previa = r.estado === 'validado_cliente' ? 'validar' : r.estado === 'con_desacuerdo' || r.estado === 'resuelto_admin' ? 'desacuerdo' : null;
    if (previa !== null) {
      if (previa === decision) return { estado: r.estado, repetida: true, conObservaciones: r.conObservaciones, marcas: 0 };
      throw new ErrorComparativo('DECISION_YA_REGISTRADA');
    }
    if (r.estado !== 'confirmado_conductor') throw H1903();
    const texto = (comentario ?? '').trim() === '' ? null : (comentario ?? '').trim();
    if (decision === 'desacuerdo' && texto === null) throw new ErrorComparativo('DESACUERDO_SIN_COMENTARIO');
    // Todas las marcas se validan antes de escribir (en la base, un fallo revierte la función entera).
    const destino = marcas.map((m) => {
      const d = this.diferencias.get(m.diferenciaId);
      if (!d || d.reporteId !== reporteId || !esVigente(d.estado)) throw H1909();
      return { d, comentario: (m.comentario ?? '').trim() === '' ? null : (m.comentario ?? '').trim() };
    });
    for (const { d, comentario: c } of destino) {
      d.marcaCliente = true;
      d.comentarioCliente = c;
    }
    r.estado = decision === 'validar' ? 'validado_cliente' : 'con_desacuerdo';
    r.conObservaciones = decision === 'desacuerdo' || texto !== null || destino.length > 0;
    r.comentarioCliente = texto;
    r.respondidoAt = this.ahora();
    if (decision === 'desacuerdo') r.escaladoAt = r.respondidoAt;
    return { estado: r.estado, repetida: false, conObservaciones: r.conObservaciones, marcas: destino.length };
  }

  // Replica hu19_senal_cobro (migración D).
  async obtenerSenalCobro(servicioId: string): Promise<SenalCobro> {
    const r = [...this.reportes.values()].find((x) => x.servicioId === servicioId);
    const servicio = this.servicios.get(servicioId);
    const entrega = this.entregas.get(servicioId);
    const entregado = servicio !== undefined && (servicio.semilla.estado === 'vehiculo_entregado' || servicio.semilla.estado === 'servicio_finalizado');
    return {
      servicioId,
      reporteEstado: r ? r.estado : 'sin_reporte',
      reporteResueltoAt: r ? (r.estado === 'validado_cliente' ? r.respondidoAt : r.estado === 'resuelto_admin' ? r.resueltoAt : null) : null,
      vehiculoEntregadoAt: entrega ? entrega.at : null,
      entregadoPorRol: entrega ? entrega.rol : null,
      entregadoPorBypass: entrega ? entrega.rol === 'admin' && entrega.conMotivo : null,
      cobroHabilitado: r !== undefined && (r.estado === 'validado_cliente' || r.estado === 'resuelto_admin') && entregado && entrega !== undefined,
    };
  }

  // Replica hu19_metricas_servicio (migración D).
  async metricasServicio(servicioId: string): Promise<MetricasAdmin | null> {
    const r = [...this.reportes.values()].find((x) => x.servicioId === servicioId);
    if (!r) return null;
    const difs = [...this.diferencias.values()].filter((d) => d.reporteId === r.id);
    const cuenta = (f: (d: (typeof difs)[number]) => boolean) => difs.filter(f).length;
    const segundos = (a: Date | null, b: Date | null) => (a !== null && b !== null ? Math.round((a.getTime() - b.getTime()) / 1000) : null);
    return {
      segundosHastaRespuesta: segundos(r.respondidoAt, r.confirmadoAt),
      segundosHastaResolucion: segundos(r.resueltoAt, r.escaladoAt),
      diferencias: {
        propuestasIa: cuenta((d) => d.origen === 'ia'),
        confirmadas: cuenta((d) => d.estado === 'confirmada'),
        corregidas: cuenta((d) => d.estado === 'corregida'),
        descartadas: cuenta((d) => d.estado === 'descartada'),
        agregadasAMano: cuenta((d) => d.estado === 'agregada_a_mano'),
        preexistentes: cuenta((d) => d.categoria === 'preexistente'),
        danosNuevos: cuenta((d) => d.categoria === 'dano_nuevo'),
        alteracionesPintura: cuenta((d) => d.categoria === 'alteracion_pintura'),
        marcadasPorCliente: cuenta((d) => d.marcaCliente),
      },
    };
  }

  // Replica hu19_resolver_desacuerdo (migración D).
  async resolverDesacuerdo(reporteId: string, adminId: string, motivo: string): Promise<ResultadoResolucion> {
    if (!adminId || !this.administradores.has(adminId)) throw new ErrorComparativo('DECISION_YA_REGISTRADA');
    const r = this.reportes.get(reporteId);
    if (!r) throw H1908();
    if (r.estado === 'resuelto_admin') return { estado: r.estado, repetida: true };
    if (r.estado !== 'con_desacuerdo') throw H1903();
    const texto = motivo.trim();
    if (texto.length < 10 || texto.length > 500) throw new ErrorComparativo('MOTIVO_CORTO');
    r.estado = 'resuelto_admin';
    r.motivoResolucion = texto;
    r.resueltoAt = this.ahora();
    return { estado: r.estado, repetida: false };
  }
}
