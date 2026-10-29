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

export type TipoDocumentoPSE = 'CedulaDeCiudadania' | 'TarjetaDeIdentidad' | 'Pasaporte' | 'NIT';
export type TipoPersonaPSE = 'person' | 'company';

export interface DatosPagadorPSE {
  fullname: string;
  email: string;
  documentType: TipoDocumentoPSE;
  documentNumber: string;
  phone: string;
  address: string;
  personType: TipoPersonaPSE;
  bank: string;
}

export const REGEX_NOMBRE_PSE = /^[a-zA-ZñÑáéíóúÁÉÍÓÚ ]+$/;
export const REGEX_SOLO_DIGITOS = /^[0-9]+$/;
export const REGEX_EMAIL_VALIDO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function validarDatosPagadorPSE(datos: Partial<DatosPagadorPSE>): { valido: boolean; error?: string } {
  if (!datos.bank || datos.bank === '0') {
    return { valido: false, error: 'Debes seleccionar una entidad financiera' };
  }
  const nombre = (datos.fullname || '').trim();
  if (!nombre || nombre.length > 60 || !REGEX_NOMBRE_PSE.test(nombre)) {
    return { valido: false, error: 'El nombre solo debe contener letras y espacios (máx. 60 caracteres)' };
  }
  const email = (datos.email || '').trim();
  if (!email || email.length > 120 || !REGEX_EMAIL_VALIDO.test(email)) {
    return { valido: false, error: 'Ingresa un correo electrónico válido' };
  }
  const doc = (datos.documentNumber || '').trim();
  if (!doc || doc.length > 15 || !REGEX_SOLO_DIGITOS.test(doc)) {
    return { valido: false, error: 'El número de documento debe contener solo dígitos (máx. 15)' };
  }
  const tel = (datos.phone || '').trim().replace(/\D/g, '');
  if (tel.length !== 10) {
    return { valido: false, error: 'El celular debe tener 10 dígitos (ej. 3001234567)' };
  }
  const dir = (datos.address || '').trim();
  if (!dir || dir.length > 60) {
    return { valido: false, error: 'La dirección es obligatoria (máx. 60 caracteres)' };
  }
  return { valido: true };
}

export interface CrearServicioConPagoReq extends CrearServicioReq {
  metodoPago: SubMetodoVirtual;
  bancoCodigo?: string;
  tipoCliente?: '0' | '1';
  personType?: TipoPersonaPSE;
  documentType?: TipoDocumentoPSE;
  numeroDocumento?: string;
  fullname?: string;
  nombres?: string;
  apellidos?: string;
  email?: string;
  telefono?: string;
  address?: string;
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

export interface ReintentarPagoReq {
  metodoPago: SubMetodoVirtual;
  bancoCodigo?: string;
  tipoCliente?: '0' | '1';
  personType?: TipoPersonaPSE;
  documentType?: TipoDocumentoPSE;
  numeroDocumento?: string;
  fullname?: string;
  nombres?: string;
  apellidos?: string;
  email?: string;
  telefono?: string;
  address?: string;
  urlRetorno?: string;
}

export interface ResultadoReintentoPago {
  servicioId: string;
  estadoPago: EstadoPagoServicio;
  metodoPago: SubMetodoVirtual;
  monto: number;
  pseURL?: string;
  transactionId?: string;
  key?: string;
  base64Qr?: string;
  expirationDate?: string;
}

