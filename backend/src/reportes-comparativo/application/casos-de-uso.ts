import { LIMITES_INSPECCION } from '../../inspecciones/domain/umbrales-calidad.js';
import { AlmacenFotos } from '../../inspecciones/application/almacen-fotos.js';
import { LIMITE_COMENTARIO, sanearTexto } from '../../reportes-inicial/domain/saneador-texto.js';
import { esTipoDano, type TipoDano } from '../../reportes-inicial/domain/tipos-dano.js';
import { ANGULOS_COMPARATIVO } from '../domain/angulos.js';
import { puedeVerElCliente } from '../domain/estados.js';
import { cargarReporteDelServicio, cargarServicioAutorizado, type Actor } from './acceso.js';
import { DecisionIaPorServicio } from './decision-ia-por-servicio.js';
import { ErrorComparativo } from './errores-comparativo.js';
import { notificacionComparativoConfirmado } from '../domain/notificaciones.js';
import { NotificadorComparativo, NotificadorComparativoNulo, notificarSinFallar } from './notificador-comparativo.js';
import { ColaComparativos } from './procesador-comparativos.service.js';
import { ComparativosRepositorio, type AccionAuditoria, type ReporteRegistro, type ResultadoAuditoria, type ResultadoConfirmacion, type ServicioParaComparativo } from './comparativos.repositorio.js';
import { construirVista, reporteVisibleParaElRol, type RolVista, type VistaReporte } from './vista-reporte.js';

// HU19 · T31/T32 — Casos de uso del reporte comparativo del lado del CONDUCTOR (creación, lectura y auditoría) y la lectura por rol. Cada uno aplica primero la tabla
// de acceso (ajeno → 404, rol equivocado → 403) y después el estado (409); las reglas de fondo las repite la base (hu19_*). Sin @Injectable: el módulo los arma con
// fábricas. Los textos libres se sanean aquí (≤ 280) y se vuelven a limitar en la base.

const ACCIONES: readonly AccionAuditoria[] = ['confirmar', 'corregir', 'descartar', 'reabrir'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ANGULO = /^[a-z_]{1,50}$/;
const invalido = () => new ErrorComparativo('DATOS_INVALIDOS');

// Las escrituras del conductor solo valen con el servicio en camino de regreso (RH19-01); fuera de ahí, 409.
function exigirEnCaminoDeRegreso(servicio: Pick<ServicioParaComparativo, 'estado'>): void {
  if (servicio.estado !== 'en_camino_regreso') throw new ErrorComparativo('ESTADO_SERVICIO_INVALIDO');
}

function comentarioOpcional(valor: unknown): string | null | undefined {
  if (valor === undefined) return undefined;
  if (valor === null) return null;
  if (typeof valor !== 'string') throw invalido();
  return sanearTexto(valor, LIMITE_COMENTARIO);
}

function enlaceOpcional(valor: unknown): string | null {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string' || !UUID.test(valor)) throw invalido();
  return valor.toLowerCase();
}

// --- Creación (POST) -------------------------------------------------------------------------------------------------------
export interface ResultadoCrear {
  creado: boolean;
}

// Crea o retoma (idempotente) el reporte del servicio. La IA aplica solo si la decisión por servicio lo permite; el análisis corre aparte. Si no hay comparación
// posible (final sin cerrar), 409 «sin comparación» y NO se crea nada. Nunca lo llama una lectura.
export class CrearReporteUseCase {
  constructor(
    private readonly repositorio: ComparativosRepositorio,
    private readonly decision: DecisionIaPorServicio,
    private readonly cola: ColaComparativos,
  ) {}

  async execute(actor: Actor, servicioId: string): Promise<ResultadoCrear> {
    const servicio = await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'conductor');
    const existente = await this.repositorio.obtenerReporteDeServicio(servicioId);
    if (!existente) exigirEnCaminoDeRegreso(servicio);
    const resultado = await this.repositorio.crearReporte(servicioId, ANGULOS_COMPARATIVO, this.decision.decidir(servicio));
    if (resultado.sinComparacion || resultado.reporteId === null) throw new ErrorComparativo('SIN_COMPARACION');
    const reporte = await this.repositorio.obtenerReporte(resultado.reporteId);
    if (reporte?.estado === 'generando') this.cola.encolar(reporte.id);
    return { creado: resultado.creado };
  }
}

// --- Lectura (GET) ---------------------------------------------------------------------------------------------------------
// Devuelve la vista del rol. NO crea el reporte: sin reporte, 404. El cliente no ve generando ni borradores (el mismo 404). Si un conductor o el administrador
// lee un reporte que se está generando, se retoma el análisis (el reclamo de la base evita duplicarlo).
export class ObtenerReporteUseCase {
  constructor(
    private readonly repositorio: ComparativosRepositorio,
    private readonly cola: ColaComparativos,
    private readonly ahora: () => Date = () => new Date(),
  ) {}

  async execute(actor: Actor, servicioId: string): Promise<VistaReporte> {
    await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'lectura');
    const reporte = await cargarReporteDelServicio(this.repositorio, servicioId);
    const rol = actor.rol as RolVista;
    if (!reporteVisibleParaElRol(rol, reporte)) throw new ErrorComparativo('REPORTE_NO_ENCONTRADO');
    if (reporte.estado === 'generando' && rol !== 'cliente') this.cola.encolar(reporte.id);
    const vista = await this.armarVista(rol, reporte);
    // RH19-90: solo el administrador recibe las métricas del servicio (tiempos de respuesta y de resolución, y lo que hizo el conductor con lo que propuso la IA).
    if (rol === 'admin') {
      const metricas = await this.repositorio.metricasServicio(servicioId);
      if (metricas !== null) vista.metricas = metricas;
    }
    return vista;
  }

  private async armarVista(rol: RolVista, reporte: ReporteRegistro): Promise<VistaReporte> {
    const [angulos, diferencias, preexistentes] = await Promise.all([
      this.repositorio.listarAngulos(reporte.id),
      this.repositorio.listarDiferencias(reporte.id),
      this.repositorio.sugerirPreexistentes(reporte.id),
    ]);
    return construirVista({ rol, reporte, angulos, diferencias, preexistentes, ahora: this.ahora() });
  }
}

// --- URL firmada de una foto del reporte ------------------------------------------------------------------------------------
// La única forma en que alguien ve las fotos: por el backend, con la llave de servicio, con una URL de vida corta (180 s, la de HU13). La foto debe ser de un ÁNGULO del
// reporte de ESTE servicio; si no, el mismo 404 que una inexistente. El cliente solo desde que el reporte está confirmado. La respuesta trae solo la URL y su vigencia.
export class ObtenerUrlFotoUseCase {
  constructor(
    private readonly repositorio: ComparativosRepositorio,
    private readonly almacen: AlmacenFotos,
  ) {}

  async execute(actor: Actor, servicioId: string, fotoId: string): Promise<{ url: string; expiraEnSegundos: number }> {
    await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'lectura');
    const reporte = await cargarReporteDelServicio(this.repositorio, servicioId);
    if (actor.rol === 'cliente' && !puedeVerElCliente(reporte.estado)) throw new ErrorComparativo('REPORTE_NO_ENCONTRADO');
    const ruta = await this.repositorio.rutaDeFotoDelReporte(reporte.id, fotoId);
    if (ruta === null) throw new ErrorComparativo('REPORTE_NO_ENCONTRADO');
    try {
      const url = await this.almacen.firmar(ruta, LIMITES_INSPECCION.vigenciaUrlSegundos);
      return { url, expiraEnSegundos: LIMITES_INSPECCION.vigenciaUrlSegundos };
    } catch {
      // El error crudo de Storage puede traer la ruta: no sale.
      throw new ErrorComparativo('NO_DISPONIBLE');
    }
  }
}

// --- Auditoría del conductor -----------------------------------------------------------------------------------------------
abstract class CasoDelConductor {
  constructor(protected readonly repositorio: ComparativosRepositorio) {}

  // Servicio del conductor asignado, en camino de regreso, con el reporte en borrador.
  protected async cargarBorrador(actor: Actor, servicioId: string): Promise<ReporteRegistro> {
    const servicio = await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'conductor');
    exigirEnCaminoDeRegreso(servicio);
    const reporte = await cargarReporteDelServicio(this.repositorio, servicioId);
    if (reporte.estado === 'generando') throw new ErrorComparativo('REPORTE_GENERANDO');
    if (reporte.estado !== 'borrador_ia' && reporte.estado !== 'borrador_manual') throw new ErrorComparativo('REPORTE_NO_ADMITE_CAMBIOS');
    return reporte;
  }
}

export interface EntradaAuditoria {
  accion?: unknown;
  tipoFinal?: unknown;
  hallazgoInicialId?: unknown;
  comentario?: unknown;
}

// Confirmar, corregir, descartar o reabrir UNA diferencia. Lo que dijo la IA no se toca (la base lo impide).
export class AuditarDiferenciaUseCase extends CasoDelConductor {
  async execute(actor: Actor, servicioId: string, diferenciaId: string, entrada: EntradaAuditoria): Promise<ResultadoAuditoria> {
    if (typeof entrada.accion !== 'string' || !ACCIONES.includes(entrada.accion as AccionAuditoria)) throw invalido();
    const accion = entrada.accion as AccionAuditoria;
    let tipoFinal: TipoDano | undefined;
    if (accion === 'corregir') {
      if (!esTipoDano(entrada.tipoFinal)) throw invalido();
      tipoFinal = entrada.tipoFinal;
    } else if (entrada.tipoFinal !== undefined && entrada.tipoFinal !== null) {
      throw invalido();
    }
    const hallazgoInicialId = enlaceOpcional(entrada.hallazgoInicialId);
    const comentario = comentarioOpcional(entrada.comentario);
    const reporte = await this.cargarBorrador(actor, servicioId);
    // La diferencia debe ser de ESTE reporte: si no, es como si no existiera (no se revela que existe en otro servicio).
    const propia = (await this.repositorio.listarDiferencias(reporte.id)).some((d) => d.id === diferenciaId);
    if (!propia) throw new ErrorComparativo('REPORTE_NO_ENCONTRADO');
    return this.repositorio.auditarDiferencia(diferenciaId, actor.userId, accion, { tipoFinal, hallazgoInicialId, comentario });
  }
}

export interface EntradaAgregar {
  angulo?: unknown;
  tipo?: unknown;
  hallazgoInicialId?: unknown;
  comentario?: unknown;
}

export class AgregarDiferenciaUseCase extends CasoDelConductor {
  async execute(actor: Actor, servicioId: string, entrada: EntradaAgregar) {
    if (typeof entrada.angulo !== 'string' || !ANGULO.test(entrada.angulo) || !esTipoDano(entrada.tipo)) throw invalido();
    const hallazgoInicialId = enlaceOpcional(entrada.hallazgoInicialId);
    const comentario = comentarioOpcional(entrada.comentario);
    const reporte = await this.cargarBorrador(actor, servicioId);
    return this.repositorio.agregarDiferencia(reporte.id, entrada.angulo, actor.userId, { tipo: entrada.tipo, hallazgoInicialId, comentario });
  }
}

export class MarcarAnguloUseCase extends CasoDelConductor {
  async execute(actor: Actor, servicioId: string, angulo: string, marca: unknown) {
    if (!ANGULO.test(angulo) || (marca !== 'igual' && marca !== 'pendiente')) throw invalido();
    const reporte = await this.cargarBorrador(actor, servicioId);
    return this.repositorio.marcarAngulo(reporte.id, angulo, actor.userId, marca);
  }
}

export class MarcarSinDiferenciasUseCase extends CasoDelConductor {
  async execute(actor: Actor, servicioId: string) {
    const reporte = await this.cargarBorrador(actor, servicioId);
    return this.repositorio.marcarAngulosSinDiferencias(reporte.id, actor.userId);
  }
}

// Confirma el reporte: desde ese momento lo ve el cliente. Idempotente: repetir devuelve el mismo resultado aunque el servicio ya haya avanzado.
export class ConfirmarReporteUseCase {
  constructor(
    private readonly repositorio: ComparativosRepositorio,
    private readonly notificador: NotificadorComparativo = new NotificadorComparativoNulo(),
  ) {}

  async execute(actor: Actor, servicioId: string): Promise<ResultadoConfirmacion> {
    const servicio = await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'conductor');
    const reporte = await cargarReporteDelServicio(this.repositorio, servicioId);
    if (reporte.estado === 'confirmado_conductor') return this.repositorio.confirmarReporte(reporte.id, actor.userId);
    exigirEnCaminoDeRegreso(servicio);
    if (reporte.estado === 'generando') throw new ErrorComparativo('REPORTE_GENERANDO');
    if (reporte.estado !== 'borrador_ia' && reporte.estado !== 'borrador_manual') throw new ErrorComparativo('REPORTE_NO_ADMITE_CAMBIOS');
    const resultado = await this.repositorio.confirmarReporte(reporte.id, actor.userId);
    // RH19-44: desde aquí el cliente puede ver el reporte; se le avisa (sin hacer fallar la confirmación, que ya quedó hecha).
    if (!resultado.repetida && servicio.clienteUserId) {
      await notificarSinFallar(this.notificador, { ...notificacionComparativoConfirmado(servicioId), userId: servicio.clienteUserId, servicioId });
    }
    return resultado;
  }
}
