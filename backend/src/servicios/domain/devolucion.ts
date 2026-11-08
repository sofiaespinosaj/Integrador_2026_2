// HU42 — Solicitud de devolución de dinero por cancelación (anticipada o tardía)

export const MSG_DEVOLUCION_RADICADA =
  'Su solicitud de reembolso ha sido enviada. El dinero será devuelto a su cuenta en aproximadamente 15 días hábiles.';

export const MSG_SERVICIO_NO_PAGADO =
  'No se puede radicar una devolución para un servicio sin pago confirmado';

export const MSG_SERVICIO_NO_CANCELABLE =
  'El servicio no se encuentra en un estado apto para cancelación o devolución';

export const MSG_DEVOLUCION_YA_RADICADA =
  'Este servicio ya cuenta con una solicitud de devolución radicada';

export interface DatosPrecargadosCliente {
  titularNombre: string;
  tipoDocumento: string;
  numeroDocumento: string;
  correoNotificacion: string;
  tieneCuentaPrevia: boolean;
  banco?: string;
  tipoCuenta?: string;
  numeroCuentaMascara?: string;
}

export interface CotizacionDevolucion {
  servicioId: string;
  montoPagado: number;
  /** Alias por compatibilidad con clientes frontend. */
  montoAbonado?: number;
  esCancelacionTardia: boolean;
  porcentajePenalizacion: number;
  montoPenalizacion: number;
  montoADevolver: number;
  minutosRestantes: number;
  umbralMinutos: number;
  politicaTexto: string;
  datosPrecargados: DatosPrecargadosCliente;
}

export interface SolicitudDevolucionRespuesta {
  id: string;
  radicado: string;
  servicioId: string;
  clienteId: string;
  montoPagado: number;
  /** Alias por compatibilidad con clientes frontend. */
  montoAbonado?: number;
  esCancelacionTardia: boolean;
  porcentajePenalizacion: number;
  montoPenalizacion: number;
  montoADevolver: number;
  motivoCancelacion?: string | null;
  titularNombre: string;
  tipoDocumento: string;
  numeroDocumento: string;
  banco: string;
  tipoCuenta: string;
  numeroCuentaMascara: string;
  correoNotificacion: string;
  estado: 'pendiente' | 'en_proceso' | 'reembolsado' | 'rechazado';
  referenciaTransferencia?: string | null;
  motivoRechazo?: string | null;
  comprobanteUrl?: string | null;
  gestionadoAt?: string | null;
  aviso: string;
  createdAt: string;
}
