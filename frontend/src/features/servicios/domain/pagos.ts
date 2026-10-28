import type { CrearServicioReq, ServicioCreado } from './solicitud';

export type MetodoPagoPrincipal = 'virtual' | 'efectivo';
export type SubMetodoVirtual = 'pse' | 'breb';
export type EstadoPagoServicio = 'pendiente' | 'pagado' | 'fallido' | 'reembolsado';

export interface BancoPSE {
  bankCode: string;
  bankName: string;
}

export interface DetallePagoIniciado {
  estado: 'pendiente' | 'pagado';
  metodo: SubMetodoVirtual;
  pseURL?: string;
  key?: string;
  base64Qr?: string;
  expirationDate?: string;
  transactionId: string;
}

export interface CrearServicioConPagoReq extends CrearServicioReq {
  metodoPago: SubMetodoVirtual;
  bancoCodigo?: string;
  tipoCliente?: '0' | '1';
  numeroDocumento?: string;
  nombres?: string;
  apellidos?: string;
  email?: string;
  telefono?: string;
  urlRetorno?: string;
}

export interface ResultadoCrearServicioConPago {
  servicio: ServicioCreado;
  creado: boolean;
  pago: DetallePagoIniciado;
}

export interface ResultadoConsultaPago {
  servicioId: string;
  estadoPago: EstadoPagoServicio;
  metodoPago: string;
  monto: number;
  transaccionId?: string;
  mensaje?: string;
}
