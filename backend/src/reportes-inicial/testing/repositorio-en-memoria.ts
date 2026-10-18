import { ErrorReporte } from '../application/errores-reporte.js';
import {
  ReportesRepositorio,
  type AvisoConductor,
  type CambiosAuditoria,
  type ConsumoDeLote,
  type DatosFinAnalisis,
  type EntradaHallazgoManual,
  type EntradaRespuesta,
  type FotoDeInspeccion,
  type HallazgoIaNuevo,
  type HallazgoRegistro,
  type InspeccionParaReporte,
  type PendienteCliente,
  type ReporteRegistro,
  type ResultadoAjuste,
  type ResultadoEnvio,
  type ResultadoFinAnalisis,
  type ResultadoReclamo,
  type ResultadoRespuesta,
  type ServicioParaReporte,
} from '../application/reportes.repositorio.js';
import { esBorrador, esTerminal } from '../domain/estados.js';
import { esTipoDano } from '../domain/tipos-dano.js';
import type { ZonaAproximada } from '../domain/validador-salida.js';

// HU15 · T08 — Dobles de prueba EN MEMORIA para los casos de uso y el procesador. El repositorio imita las reglas de las funciones y los
// triggers de la migración B (hu15_crear_reporte, hu15_reclamar_reporte, hu15_agregar_hallazgos_ia, hu15_terminar_analisis,
// hu15_enviar_reporte, hu15_responder_reporte, hu15_ajustar_reporte y los triggers de reportes y hallazgos): repositorio-en-memoria.spec.ts
// lo comprueba caso por caso contra sql/prueba-ejecutable.sql. Solo para pruebas; no se importa desde código de producción.
//
// Atomicidad: cada operación es síncrona por dentro (sin `await` entre leer y escribir), así que dos llamadas «a la vez» no se mezclan, y
// las que cambian varias filas se deshacen enteras si fallan (como la transacción de la función SQL).

const copia = <T>(valor: T): T => structuredClone(valor);
const ESCALA_ZONA = 10_000;
const largo = (texto: string) => Array.from(texto).length;
const sinVacio = (texto: string | null | undefined): string | null => {
  const t = typeof texto === 'string' ? texto.trim() : '';
  return t === '' ? null : t;
};

const noExiste = () => new ErrorReporte('REPORTE_NO_ENCONTRADO');
const noAdmiteCambios = () => new ErrorReporte('REPORTE_NO_ADMITE_CAMBIOS');
const datosInvalidos = () => new ErrorReporte('DATOS_INVALIDOS');

// Los CHECK de reporte_hallazgos (migración A): tipo del enum cerrado, zona con las cuatro coordenadas dentro de la imagen, confianza 0–1
// solo en los de IA y largos máximos.
function zonaValida(zona: ZonaAproximada | null): boolean {
  if (zona === null) return true;
  const n = [zona.x, zona.y, zona.ancho, zona.alto].map((v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * ESCALA_ZONA) : Number.NaN));
  if (n.some(Number.isNaN)) return false;
  const [x, y, ancho, alto] = n as [number, number, number, number];
  return x >= 0 && y >= 0 && ancho > 0 && alto > 0 && x + ancho <= ESCALA_ZONA && y + alto <= ESCALA_ZONA;
}

function exigirCamposValidos(h: Pick<HallazgoRegistro, 'tipo' | 'zona' | 'confianza' | 'origen' | 'descripcion' | 'comentario' | 'comentarioCliente'>): void {
  const confianzaOk =
    h.origen === 'ia' ? typeof h.confianza === 'number' && Number.isFinite(h.confianza) && h.confianza >= 0 && h.confianza <= 1 : h.confianza === null;
  if (
    !esTipoDano(h.tipo) ||
    !zonaValida(h.zona) ||
    !confianzaOk ||
    (h.descripcion !== null && largo(h.descripcion) > 140) ||
    (h.comentario !== null && largo(h.comentario) > 280) ||
    (h.comentarioCliente !== null && largo(h.comentarioCliente) > 280)
  ) {
    throw datosInvalidos();
  }
}

export class ReportesRepositorioMemoria extends ReportesRepositorio {
  private readonly servicios = new Map<string, ServicioParaReporte>();
  private readonly inspecciones = new Map<string, InspeccionParaReporte>();
  private readonly fotos = new Map<string, FotoDeInspeccion>();
  private reportes: ReporteRegistro[] = [];
  private hallazgos: HallazgoRegistro[] = [];
  private secuencia = 0;
  private readonly fallos = new Map<string, unknown>();
  // Nombres de los métodos llamados, en orden (para comprobar qué NO se llamó).
  readonly llamadas: string[] = [];

  // `ahora` es el reloj del SERVIDOR (la base): en las pruebas se controla para avanzar el tiempo.
  constructor(private readonly ahora: () => Date = () => new Date()) {
    super();
  }

  // --- Preparación de escenarios (solo pruebas) ---
  agregarServicio(servicio: ServicioParaReporte): void {
    this.servicios.set(servicio.id, copia(servicio));
  }

  agregarInspeccion(inspeccion: InspeccionParaReporte): void {
    this.inspecciones.set(inspeccion.id, copia(inspeccion));
  }

  agregarFoto(foto: FotoDeInspeccion): void {
    this.fotos.set(foto.id, copia(foto));
  }

  // Fuerza que un método lance `error` (null lo quita).
  fallarEn(metodo: keyof ReportesRepositorio, error: unknown): void {
    if (error === null) this.fallos.delete(metodo);
    else this.fallos.set(metodo, error);
  }

  private entrar(metodo: string): void {
    this.llamadas.push(metodo);
    if (this.fallos.has(metodo)) throw this.fallos.get(metodo);
  }

  // Todo o nada: si `cambio` lanza, las filas vuelven a como estaban.
  private transaccion<T>(cambio: () => T): T {
    const antes = { reportes: copia(this.reportes), hallazgos: copia(this.hallazgos), secuencia: this.secuencia };
    try {
      return cambio();
    } catch (error) {
      this.reportes = antes.reportes;
      this.hallazgos = antes.hallazgos;
      this.secuencia = antes.secuencia;
      throw error;
    }
  }

  private reporteDe(reporteId: string): ReporteRegistro {
    const r = this.reportes.find((x) => x.id === reporteId);
    if (!r) throw noExiste();
    return r;
  }

  // Defensa en profundidad de la base: el usuario debe ser el conductor asignado (o el cliente dueño) del servicio del reporte; si no, el
  // mismo error que «no existe» para no revelar que el reporte existe.
  private reporteDeConductor(reporteId: string, usuarioId: string): ReporteRegistro {
    const r = this.reportes.find((x) => x.id === reporteId);
    const s = r ? this.servicios.get(r.servicioId) : undefined;
    if (!r || !s || !usuarioId || s.conductorUserId !== usuarioId) throw noExiste();
    return r;
  }

  private reporteDeCliente(reporteId: string, usuarioId: string): ReporteRegistro {
    const r = this.reportes.find((x) => x.id === reporteId);
    const s = r ? this.servicios.get(r.servicioId) : undefined;
    if (!r || !s || !usuarioId || s.clienteUserId !== usuarioId) throw noExiste();
    return r;
  }

  // La foto debe ser una toma CONFIRMADA de la MISMA inspección del reporte (trigger hu15_hallazgo_antes_insert).
  private exigirFotoDelReporte(r: ReporteRegistro, fotoId: string): void {
    const f = this.fotos.get(fotoId);
    if (!f || f.inspeccionId !== r.inspeccionId || f.estado !== 'confirmada') throw new ErrorReporte('FOTO_NO_CORRESPONDE');
  }

  private nuevoHallazgo(r: ReporteRegistro, datos: Omit<HallazgoRegistro, 'id' | 'reporteId'>): HallazgoRegistro {
    const h: HallazgoRegistro = { id: `hal-${++this.secuencia}`, reporteId: r.id, ...datos };
    this.hallazgos.push(h);
    return h;
  }

  private nuevoReporte(datos: Pick<ReporteRegistro, 'inspeccionId' | 'servicioId' | 'version' | 'estado' | 'generadoPor' | 'motivoManual'> & Partial<ReporteRegistro>): ReporteRegistro {
    const r: ReporteRegistro = {
      id: `rep-${++this.secuencia}`,
      analisisParcial: false,
      reclamadoAt: null,
      intentos: 0,
      lotesCompletados: 0,
      llamadas: 0,
      tokens: 0,
      proveedor: null,
      modelo: null,
      versionPrompt: null,
      hashRespuesta: null,
      revisadoPor: null,
      revisadoAt: null,
      enviadoAt: null,
      respondidoPor: null,
      respondidoAt: null,
      conCorrecciones: null,
      comentarioCliente: null,
      ronda: 0,
      escaladoAt: null,
      vistoConductorAt: null,
      createdAt: this.ahora(),
      ...datos,
    };
    this.reportes.push(r);
    return r;
  }

  // --- Lecturas ---
  async obtenerServicio(servicioId: string): Promise<ServicioParaReporte | null> {
    this.entrar('obtenerServicio');
    const s = this.servicios.get(servicioId);
    return s ? copia(s) : null;
  }

  async obtenerInspeccionInicial(servicioId: string): Promise<InspeccionParaReporte | null> {
    this.entrar('obtenerInspeccionInicial');
    const i = [...this.inspecciones.values()].find((x) => x.servicioId === servicioId);
    return i ? copia(i) : null;
  }

  async listarFotosConfirmadas(inspeccionId: string): Promise<FotoDeInspeccion[]> {
    this.entrar('listarFotosConfirmadas');
    return copia([...this.fotos.values()].filter((f) => f.inspeccionId === inspeccionId && f.estado === 'confirmada'));
  }

  async obtenerFoto(fotoId: string): Promise<FotoDeInspeccion | null> {
    this.entrar('obtenerFoto');
    const f = this.fotos.get(fotoId);
    return f ? copia(f) : null;
  }

  async obtenerReporte(reporteId: string): Promise<ReporteRegistro | null> {
    this.entrar('obtenerReporte');
    const r = this.reportes.find((x) => x.id === reporteId);
    return r ? copia(r) : null;
  }

  async obtenerReporteVigente(servicioId: string): Promise<ReporteRegistro | null> {
    this.entrar('obtenerReporteVigente');
    const r = this.reportes.find((x) => x.servicioId === servicioId && x.estado !== 'reemplazado');
    return r ? copia(r) : null;
  }

  async listarReportesDeInspeccion(inspeccionId: string): Promise<ReporteRegistro[]> {
    this.entrar('listarReportesDeInspeccion');
    return copia(this.reportes.filter((r) => r.inspeccionId === inspeccionId).sort((a, b) => a.version - b.version));
  }

  async listarHallazgos(reporteId: string): Promise<HallazgoRegistro[]> {
    this.entrar('listarHallazgos');
    return copia(this.hallazgos.filter((h) => h.reporteId === reporteId));
  }

  async obtenerHallazgo(hallazgoId: string): Promise<HallazgoRegistro | null> {
    this.entrar('obtenerHallazgo');
    const h = this.hallazgos.find((x) => x.id === hallazgoId);
    return h ? copia(h) : null;
  }

  async listarPendientesCliente(clienteUserId: string): Promise<PendienteCliente[]> {
    this.entrar('listarPendientesCliente');
    return this.reportes
      .filter((r) => r.estado === 'enviado_cliente' && r.enviadoAt !== null && this.servicios.get(r.servicioId)?.clienteUserId === clienteUserId)
      .map((r) => ({ servicioId: r.servicioId, reporteId: r.id, version: r.version, enviadoAt: new Date(r.enviadoAt as Date) }));
  }

  async listarAvisosConductor(conductorUserId: string): Promise<AvisoConductor[]> {
    this.entrar('listarAvisosConductor');
    const avisos: AvisoConductor[] = [];
    for (const r of this.reportes) {
      if ((r.estado !== 'aceptado' && r.estado !== 'con_discrepancia') || r.respondidoAt === null || r.vistoConductorAt !== null) continue;
      if (this.servicios.get(r.servicioId)?.conductorUserId !== conductorUserId) continue;
      avisos.push({
        servicioId: r.servicioId,
        reporteId: r.id,
        version: r.version,
        estado: r.estado,
        conCorrecciones: r.conCorrecciones ?? false,
        respondidoAt: new Date(r.respondidoAt),
        escalado: r.escaladoAt !== null,
      });
    }
    return avisos;
  }

  async listarGenerandoReclamables(leaseSegundos: number): Promise<string[]> {
    this.entrar('listarGenerandoReclamables');
    return this.reportes.filter((r) => r.estado === 'generando' && this.leaseVencido(r, leaseSegundos)).map((r) => r.id);
  }

  async sumarTokensDelMes(): Promise<number> {
    this.entrar('sumarTokensDelMes');
    const ahora = this.ahora();
    return this.reportes
      .filter((r) => r.createdAt.getUTCFullYear() === ahora.getUTCFullYear() && r.createdAt.getUTCMonth() === ahora.getUTCMonth())
      .reduce((suma, r) => suma + r.tokens, 0);
  }

  private leaseVencido(r: ReporteRegistro, leaseSegundos: number): boolean {
    return r.reclamadoAt === null || this.ahora().getTime() - r.reclamadoAt.getTime() > leaseSegundos * 1000;
  }

  // --- Escrituras ---
  async crearReporte(inspeccionId: string, iaActiva: boolean): Promise<{ reporte: ReporteRegistro; creado: boolean }> {
    this.entrar('crearReporte');
    const insp = this.inspecciones.get(inspeccionId);
    if (!insp) throw noExiste();
    if (insp.estado !== 'cerrada') throw new ErrorReporte('INSPECCION_SIN_CERRAR');
    const vigente = this.reportes.find((r) => r.inspeccionId === inspeccionId && r.estado !== 'reemplazado');
    if (vigente) return { reporte: copia(vigente), creado: false };
    const reporte = this.nuevoReporte({
      inspeccionId,
      servicioId: insp.servicioId,
      version: 1,
      estado: iaActiva ? 'generando' : 'borrador_manual',
      generadoPor: iaActiva ? 'ia' : 'manual',
      motivoManual: iaActiva ? null : 'ia_apagada',
    });
    return { reporte: copia(reporte), creado: true };
  }

  async reclamarReporte(reporteId: string, maxIntentos: number, leaseSegundos: number): Promise<ResultadoReclamo> {
    this.entrar('reclamarReporte');
    const r = this.reporteDe(reporteId);
    // Primero la actualización condicional: solo si se genera, quedan intentos y no hay un reclamo vigente.
    if (r.estado === 'generando' && r.intentos < maxIntentos && this.leaseVencido(r, leaseSegundos)) {
      r.reclamadoAt = this.ahora();
      r.intentos += 1;
      return { reclamado: true, intentos: r.intentos };
    }
    // Sin intentos y sin reclamo vigente: el reporte pasa solo a borrador manual, conservando lo ya detectado.
    if (r.estado === 'generando' && r.intentos >= maxIntentos && this.leaseVencido(r, leaseSegundos)) {
      r.analisisParcial = this.hallazgos.some((h) => h.reporteId === r.id);
      r.estado = 'borrador_manual';
      r.generadoPor = 'manual';
      r.motivoManual = 'fallo_proveedor';
    }
    return { reclamado: false, estado: r.estado };
  }

  async liberarReclamo(reporteId: string): Promise<void> {
    this.entrar('liberarReclamo');
    const r = this.reportes.find((x) => x.id === reporteId);
    if (r && r.estado === 'generando') r.reclamadoAt = null;
  }

  async agregarHallazgosIa(reporteId: string, hallazgos: HallazgoIaNuevo[], consumo: ConsumoDeLote): Promise<{ insertados: number }> {
    this.entrar('agregarHallazgosIa');
    return this.transaccion(() => {
      const r = this.reporteDe(reporteId);
      if (r.estado !== 'generando') throw noAdmiteCambios();
      for (const h of hallazgos) {
        this.exigirFotoDelReporte(r, h.fotoId);
        const nuevo = { tipo: h.tipo, zona: h.zona, confianza: h.confianza, origen: 'ia' as const, descripcion: h.descripcion, comentario: null, comentarioCliente: null };
        exigirCamposValidos(nuevo);
        this.nuevoHallazgo(r, { fotoId: h.fotoId, ...nuevo, estado: 'propuesto', noCoincide: false, autorId: null });
      }
      r.llamadas += Math.max(consumo.llamadas, 0);
      r.tokens += Math.max(consumo.tokens, 0);
      r.lotesCompletados += Math.max(consumo.lotes, 0);
      return { insertados: hallazgos.length };
    });
  }

  async terminarAnalisis(reporteId: string, datos: DatosFinAnalisis): Promise<ResultadoFinAnalisis> {
    this.entrar('terminarAnalisis');
    const r = this.reporteDe(reporteId);
    if (r.estado !== 'generando') return { estado: r.estado, repetida: true };
    const manual = datos.motivoManual !== null;
    r.estado = manual ? 'borrador_manual' : 'borrador_ia';
    r.generadoPor = manual ? 'manual' : 'ia';
    r.motivoManual = datos.motivoManual;
    r.analisisParcial = datos.parcial && manual;
    r.proveedor = datos.proveedor;
    r.modelo = datos.modelo;
    r.versionPrompt = datos.versionPrompt;
    r.hashRespuesta = datos.hash;
    return { estado: r.estado, repetida: false };
  }

  async auditarHallazgo(hallazgoId: string, cambios: CambiosAuditoria): Promise<HallazgoRegistro> {
    this.entrar('auditarHallazgo');
    return this.transaccion(() => {
      const h = this.hallazgos.find((x) => x.id === hallazgoId);
      if (!h) throw noExiste();
      const r = this.reporteDe(h.reporteId);
      // Trigger hu15_hallazgo_antes_update. El texto libre solo se edita en un borrador (poner NULL se permite siempre: anonimización).
      if (cambios.comentario !== undefined && cambios.comentario !== null && cambios.comentario !== h.comentario && !esBorrador(r.estado)) throw noAdmiteCambios();
      if (cambios.estado !== undefined && cambios.estado !== h.estado) {
        // El estado solo cambia en un borrador, y un hallazgo revisado no vuelve a «propuesto».
        if (!esBorrador(r.estado) || (cambios.estado as string) === 'propuesto') throw noAdmiteCambios();
        if (cambios.estado !== 'confirmado' && cambios.estado !== 'descartado') throw datosInvalidos();
      }
      const comentario = cambios.comentario === undefined ? h.comentario : cambios.comentario;
      exigirCamposValidos({ ...h, comentario });
      if (cambios.estado !== undefined) h.estado = cambios.estado;
      h.comentario = comentario;
      return copia(h);
    });
  }

  async agregarHallazgoManual(reporteId: string, entrada: EntradaHallazgoManual): Promise<HallazgoRegistro> {
    this.entrar('agregarHallazgoManual');
    return this.transaccion(() => {
      const r = this.reporteDe(reporteId);
      this.exigirFotoDelReporte(r, entrada.fotoId);
      // El conductor solo agrega mientras el reporte es un borrador.
      if (!esBorrador(r.estado)) throw noAdmiteCambios();
      const campos = { tipo: entrada.tipo, zona: entrada.zona, confianza: null, origen: 'conductor' as const, descripcion: null, comentario: entrada.comentario, comentarioCliente: null };
      exigirCamposValidos(campos);
      return copia(this.nuevoHallazgo(r, { fotoId: entrada.fotoId, ...campos, estado: 'agregado_a_mano', noCoincide: false, autorId: entrada.autorId }));
    });
  }

  async enviarReporte(reporteId: string, usuarioId: string): Promise<ResultadoEnvio> {
    this.entrar('enviarReporte');
    return this.transaccion(() => {
      const r = this.reporteDeConductor(reporteId, usuarioId);
      if (r.estado === 'enviado_cliente' && r.revisadoPor === usuarioId) return { estado: r.estado, repetida: true };
      if (!esBorrador(r.estado)) throw noAdmiteCambios();
      const propuestos = this.hallazgos.filter((h) => h.reporteId === r.id && h.estado === 'propuesto').length;
      if (propuestos > 0) throw new ErrorReporte('HALLAZGOS_SIN_REVISAR', { pendientes: propuestos });
      // Las marcas de una ronda anterior se limpian: el cliente revisa la versión nueva desde cero.
      for (const h of this.hallazgos.filter((x) => x.reporteId === r.id)) {
        h.noCoincide = false;
        h.comentarioCliente = null;
      }
      const ahora = this.ahora();
      r.estado = 'enviado_cliente';
      r.enviadoAt = ahora;
      r.revisadoPor = usuarioId;
      r.revisadoAt = ahora;
      return { estado: r.estado, repetida: false };
    });
  }

  async responderReporte(reporteId: string, usuarioId: string, entrada: EntradaRespuesta): Promise<ResultadoRespuesta> {
    this.entrar('responderReporte');
    return this.transaccion(() => {
      const r = this.reporteDeCliente(reporteId, usuarioId);
      if (entrada.aceptar && r.estado === 'aceptado' && r.respondidoPor === usuarioId) return { resultado: 'aceptado', repetida: true, conCorrecciones: r.conCorrecciones ?? false };
      if (!entrada.aceptar && r.estado === 'con_discrepancia' && r.respondidoPor === usuarioId) return { resultado: 'con_discrepancia', repetida: true, conCorrecciones: true };
      if (r.estado !== 'enviado_cliente') throw noAdmiteCambios();

      const comentario = sinVacio(entrada.comentario);
      // Lo marcado se aplica solo a hallazgos confirmados o agregados a mano (lo propuesto o descartado el cliente nunca lo ve).
      for (const marca of entrada.marcas) {
        const h = this.hallazgos.find((x) => x.id === marca.hallazgoId && x.reporteId === r.id && (x.estado === 'confirmado' || x.estado === 'agregado_a_mano'));
        if (!h) continue;
        const textoMarca = sinVacio(marca.comentario);
        exigirCamposValidos({ ...h, comentarioCliente: textoMarca });
        h.noCoincide = Boolean(marca.noCoincide);
        h.comentarioCliente = textoMarca;
      }
      for (const a of entrada.agregados) {
        this.exigirFotoDelReporte(r, a.fotoId);
        const campos = { tipo: a.tipo, zona: a.zona, confianza: null, origen: 'cliente' as const, descripcion: null, comentario: sinVacio(a.comentario), comentarioCliente: null };
        exigirCamposValidos(campos);
        this.nuevoHallazgo(r, { fotoId: a.fotoId, ...campos, estado: 'agregado_a_mano', noCoincide: false, autorId: usuarioId });
      }

      const huboCorrecciones =
        entrada.agregados.length > 0 || comentario !== null || this.hallazgos.some((h) => h.reporteId === r.id && (h.noCoincide || h.comentarioCliente !== null));
      if (comentario !== null && largo(comentario) > 500) throw datosInvalidos();
      const ahora = this.ahora();
      if (entrada.aceptar) {
        r.estado = 'aceptado';
        r.respondidoPor = usuarioId;
        r.respondidoAt = ahora;
        r.conCorrecciones = huboCorrecciones;
        r.comentarioCliente = comentario;
        r.vistoConductorAt = null;
        return { resultado: 'aceptado', repetida: false, conCorrecciones: huboCorrecciones };
      }
      if (!huboCorrecciones) throw new ErrorReporte('DISCREPANCIA_SIN_DETALLE');
      r.estado = 'con_discrepancia';
      r.respondidoPor = usuarioId;
      r.respondidoAt = ahora;
      r.conCorrecciones = true;
      r.comentarioCliente = comentario;
      r.ronda += 1;
      r.vistoConductorAt = null;
      if (r.ronda >= entrada.maxRondas) r.escaladoAt = r.escaladoAt ?? ahora;
      return { resultado: 'con_discrepancia', repetida: false, conCorrecciones: true };
    });
  }

  async ajustarReporte(reporteId: string, usuarioId: string): Promise<ResultadoAjuste> {
    this.entrar('ajustarReporte');
    return this.transaccion(() => {
      const r = this.reporteDeConductor(reporteId, usuarioId);
      if (r.estado === 'reemplazado') {
        const siguiente = this.reportes.find((x) => x.inspeccionId === r.inspeccionId && x.version === r.version + 1);
        if (!siguiente) throw noExiste();
        return { reporteId: siguiente.id, repetida: true };
      }
      if (r.estado !== 'con_discrepancia') throw noAdmiteCambios();
      r.estado = 'reemplazado';
      const nuevo = this.nuevoReporte({
        inspeccionId: r.inspeccionId,
        servicioId: r.servicioId,
        version: r.version + 1,
        estado: 'borrador_manual',
        generadoPor: 'manual',
        motivoManual: 'ajuste_discrepancia',
        ronda: r.ronda,
        escaladoAt: r.escaladoAt,
      });
      // Lo que el cliente marcó o agregó vuelve a «propuesto» para que el conductor decida; lo descartado no se copia (queda en la versión
      // anterior, que conserva su historial completo).
      for (const h of this.hallazgos.filter((x) => x.reporteId === r.id && x.estado !== 'descartado')) {
        this.exigirFotoDelReporte(nuevo, h.fotoId);
        const { id: _id, reporteId: _reporteId, ...resto } = copia(h);
        this.nuevoHallazgo(nuevo, { ...resto, estado: h.origen === 'cliente' || h.noCoincide ? 'propuesto' : h.estado });
      }
      return { reporteId: nuevo.id, repetida: false };
    });
  }

  async marcarVisto(reporteId: string): Promise<void> {
    this.entrar('marcarVisto');
    const r = this.reporteDe(reporteId);
    // En un reporte definitivo el aviso se marca UNA sola vez (la segunda es un cambio al reporte).
    if (esTerminal(r.estado) && r.vistoConductorAt !== null) throw noAdmiteCambios();
    r.vistoConductorAt = this.ahora();
  }
}
