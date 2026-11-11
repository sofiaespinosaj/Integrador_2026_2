import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  contarAlertas,
  estadosVacios,
  evaluarConfianza,
  MSG_NO_DISPONIBLE,
  normalizarPaginacion,
  ordenarAlertas,
  promedioPorEtapa,
  clasificarConductor,
  resolverRango,
  type AlertaDto,
  type MetricasDashboardDto,
  type TipoAlerta,
} from '../domain/admin-dashboard.js';
import { esEstadoServicio } from '../../servicios/domain/matriz-transiciones.js';
import { AdminDashboardRepositorio } from './admin-dashboard.repositorio.js';

// HU26 — Casos de uso del panel. Supervisión integral y verificación manual (PATCH de estados de verificación).
@Injectable()
export class AdminDashboardService {
  constructor(private readonly repo: AdminDashboardRepositorio) {}

  esAdministrador(userId: string) {
    return this.repo.esAdministrador(userId);
  }

  async alertas(tipo?: TipoAlerta): Promise<AlertaDto[]> {
    const [escalados, baja, rostro, pendientes, devoluciones] = await Promise.all([
      this.repo.alertasReportesEscalados(),
      this.repo.alertasBajaConfianza(),
      this.repo.alertasRostroFallido(),
      this.repo.alertasConductoresPendientes(),
      this.repo.alertasDevolucionesPendientes(),
    ]);
    const todas = ordenarAlertas([...escalados, ...baja, ...rostro, ...pendientes, ...devoluciones]);
    return tipo ? todas.filter((a) => a.tipo === tipo) : todas;
  }

  async metricas(desdeTxt?: string, hastaTxt?: string): Promise<MetricasDashboardDto> {
    const { desde, hasta } = resolverRango(desdeTxt, hastaTxt);
    const [servicios, acumulado, estadosConductor, alertas] = await Promise.all([
      this.repo.serviciosEnRango(desde, hasta),
      this.repo.ingresosAcumulados(),
      this.repo.estadosVerificacionConductores(),
      this.alertas(),
    ]);

    const serviciosPorEstado = estadosVacios();
    let periodo = 0;
    let cobros = 0;
    for (const s of servicios) {
      if (esEstadoServicio(s.estado)) serviciosPorEstado[s.estado]++;
      if (s.estado === 'servicio_finalizado') periodo += s.precio;
      if (s.estado === 'cancelado') cobros += s.montoCobroDesplazamiento;
    }

    const eventos = await this.repo.eventosDeServicios(servicios.map((s) => s.id));

    const conductores = { activos: 0, pendientesAprobacion: 0, otros: 0, total: estadosConductor.length };
    for (const e of estadosConductor) {
      const c = clasificarConductor(e);
      if (c === 'activo') conductores.activos++;
      else if (c === 'pendiente') conductores.pendientesAprobacion++;
      else conductores.otros++;
    }

    const totalPqrs = this.repo.totalPqrsAbiertas ? await this.repo.totalPqrsAbiertas() : 0;

    return {
      generadoAt: new Date().toISOString(),
      rango: { desde: desde.toISOString(), hasta: hasta.toISOString() },
      serviciosPorEstado,
      totalServicios: servicios.length,
      completados: serviciosPorEstado.servicio_finalizado,
      cancelados: serviciosPorEstado.cancelado,
      tiempoPromedioPorEtapa: promedioPorEtapa(eventos),
      ingresos: { acumulado, periodo, cobrosPorCancelacion: cobros, moneda: 'COP' },
      conductores,
      pqrs: {
        abiertas: totalPqrs,
        disponible: true,
        mensaje: totalPqrs > 0 ? `${totalPqrs} solicitudes pendientes de atención` : 'Sin PQRS pendientes',
      },
      alertas: contarAlertas(alertas),
    };
  }

  async listarServicios(q: {
    estado?: string;
    desde?: string;
    hasta?: string;
    page?: number;
    limit?: number;
    cliente?: string;
    conductor?: string;
    placa?: string;
    fecha?: string;
  }) {
    const { desde, hasta } = resolverRango(q.desde, q.hasta);
    return this.repo.listarServicios(
      {
        estado: q.estado,
        desde,
        hasta,
        cliente: q.cliente,
        conductor: q.conductor,
        placa: q.placa,
        fecha: q.fecha,
      },
      normalizarPaginacion(q.page, q.limit),
    );
  }

  async detalleServicio(id: string) {
    const servicio = await this.repo.obtenerServicio(id);
    if (!servicio) throw new NotFoundException('Servicio no encontrado');
    return servicio;
  }

  async reportes(id: string) {
    await this.detalleServicio(id);
    return { servicioId: id, reportes: await this.repo.reportesDeServicio(id) };
  }

  // Telemetría de IA de un servicio. La banda y la alerta las calcula el backend con los umbrales de la HU15.
  async telemetria(id: string) {
    await this.detalleServicio(id);
    const [reportes, rostros] = await Promise.all([this.repo.reportesDeServicio(id), this.repo.rostrosDeServicio(id)]);

    const vigente = reportes.find((r) => r.estado !== 'reemplazado') ?? null;
    const hallazgosIA = (vigente?.hallazgos ?? []).filter((h) => h.origen === 'ia');
    const confianzas = hallazgosIA.map((h) => h.confianza).filter((c): c is number => c !== null);
    const minima = confianzas.length > 0 ? Math.min(...confianzas) : null;
    const evaluada = evaluarConfianza(minima);
    const noCoinciden = (vigente?.hallazgos ?? []).filter((h) => h.noCoincide).length;
    const hayDiscrepancia = vigente?.estado === 'con_discrepancia' || noCoinciden > 0;

    return {
      servicioId: id,
      // La confianza del OCR de documentos no se guarda en ninguna tabla: se declara, no se inventa.
      ocr: { disponible: false, mensaje: MSG_NO_DISPONIBLE },
      rostro: rostros.map((v) => ({
        ...v,
        // Sin score del proveedor el backend guarda un valor fijo (100/0): solo cuenta el resultado y la prueba de vida.
        alerta: (v.resultado !== null && v.resultado !== 'aprobado') || v.pruebaVida === false,
      })),
      danos: {
        reporteId: vigente?.id ?? null,
        version: vigente?.version ?? null,
        estado: vigente?.estado ?? null,
        generadoPor: vigente?.generadoPor ?? null,
        modelo: vigente?.modelo ?? null,
        umbralesProvisionales: true,
        confianzaMinima: evaluada.confianza,
        banda: evaluada.banda,
        alerta: evaluada.alerta,
        hallazgos: (vigente?.hallazgos ?? []).map((h) => ({ ...h, ...evaluarConfianza(h.confianza), confianza: h.confianza })),
      },
      comparativo: {
        hayDiscrepancia,
        hallazgosNoCoinciden: noCoinciden,
        estadoReporte: vigente?.estado ?? null,
        ronda: vigente?.ronda ?? 0,
        escaladoAt: vigente?.escaladoAt ?? null,
        comentarioCliente: vigente?.comentarioCliente ?? null,
        alerta: hayDiscrepancia || vigente?.escaladoAt != null,
      },
    };
  }

  listarConductores(q: { estado?: string; page?: number; limit?: number; buscar?: string; disponibilidad?: string }) {
    return this.repo.listarConductores(q.estado, normalizarPaginacion(q.page, q.limit), q.buscar, q.disponibilidad);
  }

  listarConductoresDisponiblesEnVivo() {
    return this.repo.listarConductoresDisponiblesEnVivo();
  }

  async detalleConductor(id: string) {
    const c = await this.repo.obtenerConductor(id);
    if (!c) throw new NotFoundException('Conductor no encontrado');
    return c;
  }

  async actualizarEstadoConductor(id: string, estado: string) {
    const c = await this.repo.actualizarEstadoConductor(id, estado);
    if (!c) throw new NotFoundException('Conductor no encontrado');
    return c;
  }

  listarClientes(q: { page?: number; limit?: number; buscar?: string; estado?: string }) {
    return this.repo.listarClientes(normalizarPaginacion(q.page, q.limit), q.buscar, q.estado);
  }

  async actualizarEstadoCliente(id: string, verificado: boolean) {
    const cl = await this.repo.actualizarEstadoCliente(id, verificado);
    if (!cl) throw new NotFoundException('Cliente no encontrado');
    return cl;
  }

  listarVehiculos(q: { page?: number; limit?: number; buscar?: string }) {
    return this.repo.listarVehiculos(normalizarPaginacion(q.page, q.limit), q.buscar);
  }

  listarLavaderos(q: { page?: number; limit?: number }) {
    return this.repo.listarLavaderos(normalizarPaginacion(q.page, q.limit));
  }

  crearLavadero(datos: {
    nombre: string;
    nit?: string;
    direccion?: string;
    telefono?: string;
    horarios?: string;
    latitud?: number;
    longitud?: number;
    fotoUrl?: string;
    estado?: string;
    visibleEnCatalogo?: boolean;
  }) {
    return this.repo.crearLavadero(datos);
  }

  async actualizarLavadero(
    id: string,
    datos: {
      nombre?: string;
      nit?: string;
      direccion?: string;
      telefono?: string;
      horarios?: string;
      latitud?: number;
      longitud?: number;
      fotoUrl?: string;
      estado?: string;
      visibleEnCatalogo?: boolean;
    },
  ) {
    const l = await this.repo.actualizarLavadero(id, datos);
    if (!l) throw new NotFoundException('Lavadero no encontrado');
    return l;
  }

  listarTiposPorLavadero(lavaderoId: string) {
    return this.repo.listarTiposPorLavadero(lavaderoId);
  }

  crearTipoLavado(
    lavaderoId: string,
    datos: {
      nombre: string;
      descripcion?: string;
      precioBase: number;
      duracionMinutos: number;
      activo?: boolean;
    },
  ) {
    return this.repo.crearTipoLavado(lavaderoId, datos);
  }

  async actualizarTipoLavado(
    lavaderoId: string,
    tipoId: string,
    datos: {
      nombre?: string;
      descripcion?: string;
      precioBase?: number;
      duracionMinutos?: number;
      activo?: boolean;
    },
  ) {
    const t = await this.repo.actualizarTipoLavado(lavaderoId, tipoId, datos);
    if (!t) throw new NotFoundException('Tipo de lavado no encontrado');
    return t;
  }

  eliminarTipoLavado(lavaderoId: string, tipoId: string) {
    return this.repo.eliminarTipoLavado(lavaderoId, tipoId);
  }

  obtenerDatosBancariosLavadero(lavaderoId: string) {
    return this.repo.obtenerDatosBancariosLavadero(lavaderoId);
  }

  guardarDatosBancariosLavadero(
    lavaderoId: string,
    datos: {
      titularNombre: string;
      tipoDocumento: string;
      numeroDocumento: string;
      banco: string;
      tipoCuenta: string;
      numeroCuenta: string;
      correoNotificacion?: string;
    },
  ) {
    return this.repo.guardarDatosBancariosLavadero(lavaderoId, datos);
  }

  listarDevoluciones(filtro?: { estado?: string; busqueda?: string }) {
    return this.repo.listarDevoluciones(filtro);
  }

  async detalleDevolucion(id: string) {
    const devolucion = await this.repo.obtenerDevolucionPorId(id);
    if (!devolucion) throw new NotFoundException('Solicitud de devolución no encontrada');
    return devolucion;
  }

  async gestionarDevolucion(
    id: string,
    adminUserId: string,
    dto: {
      estado: 'en_proceso' | 'reembolsado' | 'rechazado';
      referenciaTransferencia?: string;
      comprobanteUrl?: string;
      motivoRechazo?: string;
    },
  ) {
    const existente = await this.repo.obtenerDevolucionPorId(id);
    if (!existente) throw new NotFoundException('Solicitud de devolución no encontrada');

    if (dto.estado === 'reembolsado' && !dto.referenciaTransferencia?.trim()) {
      throw new BadRequestException('Debes ingresar la referencia o comprobante de la transferencia bancaria.');
    }

    if (dto.estado === 'rechazado' && !dto.motivoRechazo?.trim()) {
      throw new BadRequestException('Debes ingresar el motivo de rechazo de la devolución.');
    }

    return this.repo.gestionarDevolucion(id, {
      estado: dto.estado,
      referenciaTransferencia: dto.referenciaTransferencia?.trim() || null,
      comprobanteUrl: dto.comprobanteUrl?.trim() || null,
      motivoRechazo: dto.motivoRechazo?.trim() || null,
      gestionadoPor: adminUserId,
    });
  }

  // --- HU41: Gestión de Cuentas Bancarias, Nómina Conductores y Liquidación Lavaderos ---

  listarCuentasBancarias(filtro?: { estado?: string; rol?: string; busqueda?: string }) {
    return this.repo.listarCuentasBancarias(filtro);
  }

  async obtenerUrlCertificadoBancario(cuentaId: string) {
    const url = await this.repo.obtenerUrlCertificadoBancario(cuentaId);
    if (!url) throw new NotFoundException('Certificado bancario no encontrado o no disponible');
    return { url };
  }

  async aprobarCuentaBancaria(cuentaId: string, adminId: string) {
    return this.repo.aprobarCuentaBancaria(cuentaId, adminId);
  }

  async rechazarCuentaBancaria(cuentaId: string, motivo: string, adminId: string) {
    if (!motivo?.trim()) {
      throw new BadRequestException('Debes especificar un motivo para rechazar la cuenta bancaria.');
    }
    return this.repo.rechazarCuentaBancaria(cuentaId, motivo.trim(), adminId);
  }

  listarNominaConductores(periodo?: string) {
    return this.repo.listarNominaConductores(periodo);
  }

  async dispersarNominaConductor(periodo: string, referencia: string, adminId: string) {
    if (!referencia?.trim()) {
      throw new BadRequestException('La referencia de pago o dispersión es obligatoria.');
    }
    return this.repo.dispersarNominaConductor(periodo, referencia.trim(), adminId);
  }

  listarLiquidacionLavaderos(desde?: string, hasta?: string) {
    return this.repo.listarLiquidacionLavaderos(desde, hasta);
  }

  async dispersarLiquidacionLavadero(lavaderoId: string, referencia: string, periodoNomina?: string) {
    if (!referencia?.trim()) {
      throw new BadRequestException('La referencia de pago o dispersión es obligatoria.');
    }
    return this.repo.dispersarLiquidacionLavadero(lavaderoId, referencia.trim(), periodoNomina);
  }
}
