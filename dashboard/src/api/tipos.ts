export type EstadoServicio =
  | 'solicitado'
  | 'conductor_asignado'
  | 'en_camino_recogida'
  | 'inspeccion_inicial'
  | 'en_camino_lavadero'
  | 'en_lavadero'
  | 'lavado_en_proceso'
  | 'lavado_terminado'
  | 'en_camino_regreso'
  | 'vehiculo_entregado'
  | 'servicio_finalizado'
  | 'cancelado';

export type TipoAlerta =
  | 'reporte_escalado'
  | 'ia_baja_confianza'
  | 'rostro_fallido'
  | 'conductor_pendiente'
  | 'solicitud_devolucion';

export type SeveridadAlerta = 'alta' | 'media';

export type DestinoAlerta =
  | 'detalle_servicio'
  | 'HU27_verificacion_conductor'
  | 'HU31_fallo_rostro'
  | 'HU30_pqrs'
  | 'HU42_devoluciones';

export interface AlertaDto {
  tipo: TipoAlerta;
  severidad: SeveridadAlerta;
  motivo: string;
  detectadaAt: string | null;
  servicioId: string | null;
  conductorId: string | null;
  destino: DestinoAlerta;
}

export interface EtapaPromedio {
  desde: EstadoServicio;
  hasta: EstadoServicio;
  minutos: number;
  muestras: number;
}

export interface MetricasDashboardDto {
  generadoAt: string;
  rango: { desde: string; hasta: string };
  serviciosPorEstado: Record<EstadoServicio, number>;
  totalServicios: number;
  completados: number;
  cancelados: number;
  tiempoPromedioPorEtapa: EtapaPromedio[];
  ingresos: {
    acumulado: number;
    periodo: number;
    cobrosPorCancelacion: number;
    moneda: 'COP';
  };
  conductores: {
    activos: number;
    pendientesAprobacion: number;
    otros: number;
    total: number;
  };
  pqrs: {
    abiertas: number | null;
    disponible: boolean;
    mensaje: string;
  };
  alertas: {
    total: number;
    porTipo: Record<TipoAlerta, number>;
  };
}

export interface PaginaDto<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

export interface ServicioListado {
  id: string;
  estado: EstadoServicio;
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
  montoCobroDesplazamiento: number;
  notas: string | null;
}

export interface EventoTrazabilidadAdmin {
  estado: EstadoServicio;
  fechaHora: string;
  actor: { id: string; rol: string | null } | null;
  motivo: string | null;
}

export interface TrazabilidadAdminRespuesta {
  servicioId: string;
  estado: EstadoServicio;
  generadoAt: string;
  eventos: EventoTrazabilidadAdmin[];
}

export interface MensajeChat {
  id: string;
  servicioId: string;
  remitenteId: string;
  remitenteNombre: string;
  remitenteRol: 'cliente' | 'conductor' | 'admin';
  contenido: string;
  leidoAt: string | null;
  createdAt: string;
}

export interface HistorialChatAdminRespuesta {
  servicioId: string;
  estadoServicio: string;
  cliente: { id: string; nombre: string; cedula?: string };
  conductor: { id: string; nombre: string; cedula?: string } | null;
  mensajes: MensajeChat[];
}

export interface HallazgoTelemetria {
  id: string;
  tipo: string;
  confianza: number | null;
  banda: 'baja' | 'media' | 'alta' | null;
  origen: string;
  estado: string;
  noCoincide: boolean;
  alerta: boolean;
}

export interface TelemetriaServicioDto {
  servicioId: string;
  ocr: {
    disponible: boolean;
    mensaje: string;
  };
  rostro: Array<{
    id: string;
    persona: 'cliente' | 'conductor';
    intento: number | null;
    coincidencia: number | null;
    pruebaVida: boolean | null;
    resultado: string | null;
    alerta: boolean;
  }>;
  danos: {
    reporteId: string | null;
    version: number | null;
    estado: string | null;
    generadoPor: string | null;
    modelo: string | null;
    umbralesProvisionales: boolean;
    confianzaMinima: number | null;
    banda: 'baja' | 'media' | 'alta' | null;
    alerta: boolean;
    hallazgos: HallazgoTelemetria[];
  };
  comparativo: {
    hayDiscrepancia: boolean;
    hallazgosNoCoinciden: number;
    estadoReporte: string | null;
    ronda: number;
    escaladoAt: string | null;
    comentarioCliente: string | null;
    alerta: boolean;
  };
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

export interface ConductorEnVivoDto {
  id: string;
  nombreCompleto: string;
  telefono: string | null;
  estadoDisponibilidad: string;
  latitud: number;
  longitud: number;
  ultimaActualizacion: string;
}

export interface ClienteListado {
  id: string;
  nombre: string;
  correo: string | null;
  cedula: string | null;
  telefono?: string | null;
  rostroVerificado?: boolean;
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
  nit?: string | null;
  latitud?: number | null;
  longitud?: number | null;
  fotoUrl?: string | null;
  usuarioId?: string | null;
}

// ---- HU30: PQRS -------------------------------------------------------------
export type TipoPqrs = 'peticion' | 'queja' | 'reclamo' | 'sugerencia';
export type EstadoPqrs = 'abierto' | 'en_proceso' | 'resuelto' | 'cerrado';

export interface PqrsDetalleAdmin {
  id: string;
  radicado: number;
  usuario_id: string;
  servicio_id?: string | null;
  tipo: TipoPqrs;
  asunto: string;
  descripcion: string;
  estado: EstadoPqrs;
  respuesta_admin?: string | null;
  created_at: string;
  updated_at: string;
  usuario?: {
    id: string;
    email?: string;
    nombre?: string;
    apellido?: string;
    telefono?: string;
    rol?: string;
  } | null;
  servicio?: {
    id: string;
    estado?: string;
    precio?: number;
    created_at?: string;
    direccion_recogida?: string;
    direccion_entrega?: string;
  } | null;
}

export interface FiltroPqrs {
  estado?: EstadoPqrs;
  tipo?: TipoPqrs;
  buscar?: string;
  page?: number;
  limit?: number;
}
export interface TipoLavadoAdmin {
  id: string;
  nombre: string;
  descripcion: string;
  precioBase: number;
  duracionMinutos: number;
  activo: boolean;
  lavaderoId: string;
}

export interface CrearLavaderoAdminInput {
  nombre: string;
  nit?: string;
  telefono?: string;
  horarios?: string;
  direccion?: string;
  latitud?: number;
  longitud?: number;
  fotoUrl?: string;
  estado?: 'activo' | 'inactivo';
  visibleEnCatalogo?: boolean;
}

export interface ActualizarLavaderoAdminInput {
  nombre?: string;
  nit?: string;
  telefono?: string;
  horarios?: string;
  direccion?: string;
  latitud?: number;
  longitud?: number;
  fotoUrl?: string;
  estado?: 'activo' | 'inactivo';
  visibleEnCatalogo?: boolean;
}

export interface CrearTipoLavadoAdminInput {
  nombre: string;
  descripcion: string;
  precioBase: number;
  duracionMinutos: number;
  activo?: boolean;
}

export interface ActualizarTipoLavadoAdminInput {
  nombre?: string;
  descripcion?: string;
  precioBase?: number;
  duracionMinutos?: number;
  activo?: boolean;
}

export interface DatosBancariosLavaderoAdmin {
  id?: string;
  titularNombre: string;
  tipoDocumento: string;
  numeroDocumento: string;
  banco: string;
  tipoCuenta: string;
  numeroCuentaMascara?: string;
  correoNotificacion?: string;
  estadoVerificacion?: string;
  tieneCertificacion?: boolean;
}

export interface GuardarDatosBancariosLavaderoInput {
  titularNombre: string;
  tipoDocumento: string;
  numeroDocumento: string;
  banco: string;
  tipoCuenta: string;
  numeroCuenta: string;
  correoNotificacion?: string;
}

export type EstadoDevolucion = 'pendiente' | 'en_proceso' | 'reembolsado' | 'rechazado';

export interface DevolucionAdminDto {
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
  estado: EstadoDevolucion;
  motivoRechazo: string | null;
  referenciaTransferencia: string | null;
  comprobanteUrl: string | null;
  gestionadoPor: string | null;
  gestionadoAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GestionarDevolucionDto {
  estado: 'en_proceso' | 'reembolsado' | 'rechazado';
  referenciaTransferencia?: string;
  comprobanteUrl?: string;
  motivoRechazo?: string;
}

// --- HU41: Tipos para Cuentas Bancarias, Nómina y Liquidaciones ---

export interface CuentaBancariaAdminDto {
  id: string;
  usuarioId: string | null;
  lavaderoId: string | null;
  rol: 'conductor' | 'lavadero' | 'cliente';
  titularNombre: string;
  tipoDocumento: string;
  numeroDocumento: string;
  banco: string;
  tipoCuenta: string;
  numeroCuenta: string;
  numeroCuentaMascara: string;
  correoNotificacion: string;
  tieneCertificacion: boolean;
  certificacionPath?: string | null;
  estadoVerificacion: 'sin_registrar' | 'pendiente' | 'aprobado' | 'rechazado';
  motivoRechazo?: string | null;
  verificadoPor?: string | null;
  verificadoAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ItemNominaConductorDto {
  conductorId: string;
  userId: string;
  nombreCompleto: string;
  cedula: string;
  salarioBase: number;
  bonificaciones: number;
  deducciones: number;
  totalNeto: number;
  periodo: string;
  estadoNomina: 'pendiente' | 'pagado';
  fechaPago: string | null;
  comprobanteReferencia: string | null;
  banco: string;
  tipoCuenta: string;
  numeroCuenta: string;
  numeroCuentaMascara: string;
  cuentaAprobada: boolean;
}

export interface ResumenNominaConductoresDto {
  periodo: string;
  totalConductores: number;
  conductoresConCuentaAprobada: number;
  totalDispersar: number;
  totalDispersado: number;
  items: ItemNominaConductorDto[];
}

export interface ItemLiquidacionLavaderoDto {
  lavaderoId: string;
  nombre: string;
  direccion: string | null;
  nit: string | null;
  telefono: string | null;
  estado: string;
  totalServiciosAtendidos: number;
  montoPendiente: number;
  montoLiquidado: number;
  pendientesLiquidacionIds: string[];
  banco: string;
  tipoCuenta: string;
  numeroCuenta: string;
  numeroCuentaMascara: string;
  cuentaAprobada: boolean;
}

export interface ResumenLiquidacionLavaderosDto {
  desde: string | null;
  hasta: string | null;
  totalLavaderos: number;
  granTotalPendiente: number;
  granTotalLiquidado: number;
  items: ItemLiquidacionLavaderoDto[];
}

