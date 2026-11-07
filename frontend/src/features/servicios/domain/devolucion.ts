// Tipos de dominio para la solicitud de devolución por cancelación (HU42).

import type { BancoColombia } from '@/features/cuenta/domain/datosBancarios';

/** Mensaje estándar de confirmación que se muestra al cliente tras radicar. */
export const MSG_DEVOLUCION_RADICADA =
  'Su solicitud de reembolso ha sido enviada. El dinero será devuelto a su cuenta en aproximadamente 3 días hábiles.';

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
  montoAbonado: number;
  esCancelacionTardia: boolean;
  /** Porcentaje de penalización leído de la BD (ej. 15.00). */
  porcentajePenalizacion: number;
  montoPenalizacion: number;
  montoADevolver: number;
  /** Horas hasta el servicio en el momento del cálculo. */
  horasHastaServicio: number | null;
  datosPrecargados: DatosPrecargadosCliente;
}

/** DTO que el cliente envía al radicar la devolución. */
export interface RadicarDevolucionDto {
  banco: string;
  tipo_cuenta: string;
  numero_cuenta: string;
  confirmacion_cuenta: string;
  motivo_cancelacion?: string;
}

/** Respuesta de POST /servicios/:id/radicar-devolucion y GET /servicios/:id/devolucion. */
export interface SolicitudDevolucionRespuesta {
  id: string;
  radicado: string;
  estado: 'pendiente' | 'aprobado' | 'rechazado' | 'procesado';
  montoAbonado: number;
  montoPenalizacion: number;
  montoADevolver: number;
  esCancelacionTardia: boolean;
  porcentajePenalizacion: number;
  aviso: string;
  creadoAt: string;
}

/** Formatea un monto en pesos colombianos. */
export const formatearPesos = (monto: number): string =>
  monto.toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });

