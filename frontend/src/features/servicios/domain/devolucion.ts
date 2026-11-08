// Tipos de dominio para la solicitud de devolución por cancelación (HU42).

import type { BancoColombia } from '@/features/cuenta/domain/datosBancarios';

/** Mensaje estándar de confirmación que se muestra al cliente tras radicar. */
export const MSG_DEVOLUCION_RADICADA =
  'Su solicitud de reembolso ha sido enviada. El dinero será devuelto a su cuenta en aproximadamente 15 días hábiles.';

/** Datos precargados del perfil del cliente para autocompletar el formulario. */
export interface DatosPrecargadosCliente {
  titularNombre: string;
  tipoDocumento: string;
  numeroDocumento: string;
  correoNotificacion: string;
  /** true si el cliente ya registró datos bancarios en una devolución anterior. */
  tieneCuentaPrevia: boolean;
  /** Presentes si tieneCuentaPrevia === true. */
  banco?: BancoColombia | string;
  tipoCuenta?: string;
  numeroCuentaMascara?: string;
}

/** Respuesta de GET /servicios/:id/cotizar-devolucion. */
export interface CotizacionDevolucion {
  servicioId: string;
  montoPagado: number;
  /** Alias por compatibilidad con montoPagado. */
  montoAbonado?: number;
  esCancelacionTardia: boolean;
  /** Porcentaje de penalización leído de la BD (ej. 15.00). */
  porcentajePenalizacion: number;
  montoPenalizacion: number;
  montoADevolver: number;
  /** Minutos y horas hasta el servicio en el momento del cálculo. */
  minutosRestantes?: number;
  umbralMinutos?: number;
  politicaTexto?: string;
  horasHastaServicio?: number | null;
  datosPrecargados: DatosPrecargadosCliente;
}

/** DTO que el cliente envía al radicar la devolución. */
export interface RadicarDevolucionDto {
  banco: string;
  tipo_cuenta: string;
  numero_cuenta?: string;
  confirmacion_cuenta?: string;
  motivo_cancelacion?: string;
}

/** Respuesta de POST /servicios/:id/radicar-devolucion y GET /servicios/:id/devolucion. */
export interface SolicitudDevolucionRespuesta {
  id: string;
  radicado: string;
  servicioId?: string;
  clienteId?: string;
  estado: string;
  titularNombre?: string;
  tipoDocumento?: string;
  numeroDocumento?: string;
  banco?: string;
  tipoCuenta?: string;
  numeroCuentaMascara?: string;
  correoNotificacion?: string;
  referenciaTransferencia?: string | null;
  motivoRechazo?: string | null;
  comprobanteUrl?: string | null;
  gestionadoAt?: string | null;
  montoPagado: number;
  /** Alias por compatibilidad con montoPagado. */
  montoAbonado?: number;
  montoPenalizacion: number;
  montoADevolver: number;
  esCancelacionTardia: boolean;
  porcentajePenalizacion: number;
  aviso: string;
  createdAt?: string;
  creadoAt?: string;
}

/** Formatea un monto en pesos colombianos de forma segura ante valores nulos o indefinidos. */
export const formatearPesos = (monto?: number | null): string =>
  (Number(monto) || 0).toLocaleString('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  });

