import type {
  AlertaDto,
  CuentaBancariaAdmin,
  DispersarLiquidacionLavaderoResultado,
  DispersarNominaResultado,
  FilaEvento,
  PaginaDto,
  Paginacion,
  ResumenLiquidacionLavaderos,
  ResumenNominaConductores,
} from '../domain/admin-dashboard.js';
import type { ConductorEnVivoDto } from '../presentation/dto/conductor-en-vivo.dto.js';

// HU26 — Puerto del panel. Supervisión integral y verificación manual (PATCH de estados de verificación).

export interface FilaServicioResumen {
  id: string;
  estado: string;
  precio: number;
  montoCobroDesplazamiento: number;
  createdAt: string;
}

export interface FiltroServicios {
  estado?: string;
  desde: Date;
  hasta: Date;
  cliente?: string;
  conductor?: string;
  placa?: string;
  fecha?: string;
}

export interface ServicioListado {
  id: string;
  estado: string;
  precio: number;
  creadoAt: string;
  fechaHoraRecogida: string | null;
  direccion: string | null;
  tipoLavado: string | null;
  vehiculo: { placa: string; marca: string; linea: string } | null;
  cliente: { id: string; nombre: string } | null;
  conductor: { id: string; nombre: string } | null;
}

export interface ServicioDetalleAdmin extends ServicioListado {
  lavadero: { id: string; nombre: string; direccion: string | null } | null;
  indicacionesAcceso: string | null;
  notas: string | null;
  montoCobroDesplazamiento: number;
}

export interface HallazgoTelemetria {
  id: string;
  tipo: string;
  confianza: number | null;
  origen: string;
  estado: string;
  noCoincide: boolean;
}

export interface ReporteTelemetria {
  id: string;
  version: number;
  estado: string;
  generadoPor: string;
  motivoManual: string | null;
  proveedor: string | null;
  modelo: string | null;
  ronda: number;
  escaladoAt: string | null;
  enviadoAt: string | null;
  respondidoAt: string | null;
  comentarioCliente: string | null;
  createdAt: string;
  hallazgos: HallazgoTelemetria[];
}

export interface VerificacionRostro {
  id: string;
  persona: 'cliente' | 'conductor';
  intento: number | null;
  coincidencia: number | null;
  pruebaVida: boolean | null;
  resultado: string | null;
}

export interface ConductorListado {
  id: string;
  nombre: string;
  cedula: string | null;
  telefono: string | null;
  estadoVerificacion: string | null;
  estadoDisponibilidad: string | null;
  rostroVerificado: boolean;
  vencimientoLicencia: string | null;
}

export interface ClienteListado {
  id: string;
  nombre: string;
  correo: string | null;
  cedula: string | null;
  telefono: string | null;
  rostroVerificado: boolean;
}

export interface VehiculoListado {
  id: string;
  placa: string;
  marca: string | null;
  linea: string | null;
  modelo: number | null;
  color: string | null;
}

export interface LavaderoListado {
  id: string;
  nombre: string;
  direccion: string | null;
  telefono: string | null;
  estado: string | null;
  horarios: string | null;
  visibleEnCatalogo: boolean | null;
  latitud?: number | null;
  longitud?: number | null;
  fotoUrl?: string | null;
  usuarioId?: string | null;
  nit?: string | null;
}

export interface TipoLavadoAdminDto {
  id: string;
  nombre: string;
  descripcion: string;
  precioBase: number;
  duracionMinutos: number;
  lavaderoId: string;
  activo: boolean;
}

export interface SolicitudDevolucionAdmin {
  id: string;
  radicado: string;
  servicioId: string;
  clienteId: string;
  usuarioId: string;
  montoPagado: number;
  esCancelacionTardia: boolean;
  porcentajePenalizacion: number;
  montoPenalizacion: number;
  montoADevolver: number;
  motivoCancelacion: string | null;
  titularNombre: string;
  tipoDocumento: string;
  numeroDocumento: string;
  banco: string;
  tipoCuenta: string;
  numeroCuenta: string;
  numeroCuentaMascara: string;
  correoNotificacion: string;
  estado: string;
  motivoRechazo: string | null;
  referenciaTransferencia: string | null;
  comprobanteUrl: string | null;
  gestionadoPor: string | null;
  gestionadoAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FiltroDevolucionesAdmin {
  estado?: string;
  busqueda?: string;
}

export abstract class AdminDashboardRepositorio {
  abstract esAdministrador(userId: string): Promise<boolean>;

  abstract serviciosEnRango(desde: Date, hasta: Date): Promise<FilaServicioResumen[]>;
  abstract ingresosAcumulados(): Promise<number>;
  abstract eventosDeServicios(servicioIds: string[]): Promise<FilaEvento[]>;
  abstract estadosVerificacionConductores(): Promise<(string | null)[]>;

  abstract alertasReportesEscalados(): Promise<AlertaDto[]>;
  abstract alertasBajaConfianza(): Promise<AlertaDto[]>;
  abstract alertasRostroFallido(): Promise<AlertaDto[]>;
  abstract alertasConductoresPendientes(): Promise<AlertaDto[]>;
  abstract alertasDevolucionesPendientes(): Promise<AlertaDto[]>;
  abstract totalPqrsAbiertas(): Promise<number>;

  abstract listarServicios(filtro: FiltroServicios, pag: Paginacion): Promise<PaginaDto<ServicioListado>>;
  abstract obtenerServicio(id: string): Promise<ServicioDetalleAdmin | null>;
  abstract reportesDeServicio(servicioId: string): Promise<ReporteTelemetria[]>;
  abstract rostrosDeServicio(servicioId: string): Promise<VerificacionRostro[]>;

  abstract listarConductores(estado: string | undefined, pag: Paginacion, buscar?: string, disponibilidad?: string): Promise<PaginaDto<ConductorListado>>;
  abstract listarConductoresDisponiblesEnVivo(): Promise<ConductorEnVivoDto[]>;
  abstract obtenerConductor(id: string): Promise<ConductorListado | null>;
  abstract actualizarEstadoConductor(id: string, estado: string): Promise<ConductorListado | null>;

  abstract listarClientes(pag: Paginacion, buscar?: string, estado?: string): Promise<PaginaDto<ClienteListado>>;
  abstract actualizarEstadoCliente(id: string, verificado: boolean): Promise<ClienteListado | null>;

  abstract listarVehiculos(pag: Paginacion, buscar?: string): Promise<PaginaDto<VehiculoListado>>;
  abstract listarLavaderos(pag: Paginacion): Promise<PaginaDto<LavaderoListado>>;
  abstract crearLavadero(datos: {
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
  }): Promise<LavaderoListado>;
  abstract actualizarLavadero(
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
  ): Promise<LavaderoListado | null>;
  abstract listarTiposPorLavadero(lavaderoId: string): Promise<TipoLavadoAdminDto[]>;
  abstract crearTipoLavado(
    lavaderoId: string,
    datos: {
      nombre: string;
      descripcion?: string;
      precioBase: number;
      duracionMinutos: number;
      activo?: boolean;
    },
  ): Promise<TipoLavadoAdminDto>;
  abstract actualizarTipoLavado(
    lavaderoId: string,
    tipoId: string,
    datos: {
      nombre?: string;
      descripcion?: string;
      precioBase?: number;
      duracionMinutos?: number;
      activo?: boolean;
    },
  ): Promise<TipoLavadoAdminDto | null>;
  abstract eliminarTipoLavado(lavaderoId: string, tipoId: string): Promise<void>;
  abstract obtenerDatosBancariosLavadero(lavaderoId: string): Promise<any | null>;
  abstract guardarDatosBancariosLavadero(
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
  ): Promise<any>;

  abstract listarDevoluciones(filtro?: FiltroDevolucionesAdmin): Promise<SolicitudDevolucionAdmin[]>;
  abstract obtenerDevolucionPorId(id: string): Promise<SolicitudDevolucionAdmin | null>;
  abstract gestionarDevolucion(
    id: string,
    datos: {
      estado: 'en_proceso' | 'reembolsado' | 'rechazado';
      referenciaTransferencia?: string | null;
      comprobanteUrl?: string | null;
      motivoRechazo?: string | null;
      gestionadoPor: string;
    },
  ): Promise<SolicitudDevolucionAdmin>;

  // HU41: Auditoría de Cuentas Bancarias, Nómina Mensual de Conductores y Liquidación Lavaderos
  abstract listarCuentasBancarias(filtro?: { estado?: string; rol?: string; busqueda?: string }): Promise<CuentaBancariaAdmin[]>;
  abstract obtenerUrlCertificadoBancario(cuentaId: string): Promise<string | null>;
  abstract aprobarCuentaBancaria(cuentaId: string, adminId: string): Promise<CuentaBancariaAdmin>;
  abstract rechazarCuentaBancaria(cuentaId: string, motivo: string, adminId: string): Promise<CuentaBancariaAdmin>;
  abstract listarNominaConductores(periodo?: string): Promise<ResumenNominaConductores>;
  abstract dispersarNominaConductor(periodo: string, referencia: string, adminId: string): Promise<DispersarNominaResultado>;
  abstract listarLiquidacionLavaderos(desde?: string, hasta?: string): Promise<ResumenLiquidacionLavaderos>;
  abstract dispersarLiquidacionLavadero(lavaderoId: string, referencia: string, periodoNomina?: string): Promise<DispersarLiquidacionLavaderoResultado>;
}

