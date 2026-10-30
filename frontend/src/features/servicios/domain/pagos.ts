import type { CrearServicioReq, ServicioCreado } from './solicitud';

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

export const REGEX_NOMBRE_PSE = /^[a-zA-ZñÑáéíóúÁÉÍÓÚüÜ ]+$/;
const REGEX_SOLO_DIGITOS = /^[0-9]+$/;
const REGEX_EMAIL_VALIDO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const LARGO_MAXIMO_DIRECCION = 60;

// Las mismas reglas que DatosPagoDto del backend (y las de Megapagos).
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
  if (doc.length < 5 || doc.length > 15 || !REGEX_SOLO_DIGITOS.test(doc)) {
    return { valido: false, error: 'El número de documento debe tener entre 5 y 15 dígitos' };
  }
  const tel = (datos.phone || '').trim().replace(/\D/g, '');
  if (tel.length !== 10) {
    return { valido: false, error: 'El celular debe tener 10 dígitos (ej. 3001234567)' };
  }
  const dir = (datos.address || '').trim();
  if (!dir || dir.length > LARGO_MAXIMO_DIRECCION) {
    return { valido: false, error: 'La dirección es obligatoria (máx. 60 caracteres)' };
  }
  return { valido: true };
}

// Datos iniciales del formulario PSE a partir del perfil: lo que falte queda vacío (nunca un valor inventado).
export function datosPagadorIniciales(
  perfil: { names?: string; lastNames?: string; email?: string; documentNumber?: string; telefono?: string } | null,
  direccion: string,
): DatosPagadorPSE {
  return {
    fullname: [perfil?.names, perfil?.lastNames].map((p) => (p ?? '').trim()).filter(Boolean).join(' '),
    email: perfil?.email ?? '',
    documentType: 'CedulaDeCiudadania',
    documentNumber: (perfil?.documentNumber ?? '').replace(/\D/g, '').slice(0, 15),
    phone: (perfil?.telefono ?? '').replace(/\D/g, '').slice(-10),
    address: direccion.trim().slice(0, LARGO_MAXIMO_DIRECCION),
    personType: 'person',
    bank: '',
  };
}

// Persona jurídica paga con NIT; al volver a persona natural, un NIT pasa a cédula. Un solo cambio de estado.
export function cambiarTipoPersona(datos: DatosPagadorPSE, tipo: TipoPersonaPSE): DatosPagadorPSE {
  if (tipo === 'company') return { ...datos, personType: 'company', documentType: 'NIT' };
  return {
    ...datos,
    personType: 'person',
    documentType: datos.documentType === 'NIT' ? 'CedulaDeCiudadania' : datos.documentType,
  };
}

const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A dónde va la ruta pago-completado: atrás si hay un flujo de pago abierto; si no, al detalle del servicio (solo con
// un id con forma de uuid, nunca un texto arbitrario del enlace) o a Inicio.
export function destinoPagoCompletado(puedeVolver: boolean, servicioId?: string): 'atras' | string {
  if (puedeVolver) return 'atras';
  if (servicioId && FORMATO_UUID.test(servicioId)) return `/servicios/${encodeURIComponent(servicioId)}`;
  return '/';
}

// Cuerpo `pago` de POST /servicios/con-pago y de POST /pagos/servicio/:id/reintentar.
export interface DatosPagoReq {
  metodoPago: SubMetodoVirtual;
  bancoCodigo?: string;
  personType?: TipoPersonaPSE;
  documentType?: TipoDocumentoPSE;
  numeroDocumento?: string;
  fullname?: string;
  email?: string;
  telefono?: string;
  address?: string;
}

// PSE manda el formulario completo; Bre-B solo el método (nombre y correo salen del perfil en el backend).
export function datosPagoReq(metodo: SubMetodoVirtual, pse: DatosPagadorPSE): DatosPagoReq {
  if (metodo === 'breb') return { metodoPago: 'breb' };
  return {
    metodoPago: 'pse',
    bancoCodigo: pse.bank,
    personType: pse.personType,
    documentType: pse.documentType,
    numeroDocumento: pse.documentNumber.trim(),
    fullname: pse.fullname.trim(),
    email: pse.email.trim(),
    telefono: pse.phone.trim(),
    address: pse.address.trim(),
  };
}

export interface CrearServicioConPagoReq extends CrearServicioReq {
  pago: DatosPagoReq;
}

export interface ResultadoCrearServicioConPago {
  servicio: ServicioCreado;
  creado: boolean;
  pago: DetallePagoIniciado;
}

export interface ResultadoConsultaPago {
  servicioId: string;
  estadoPago: EstadoPagoServicio;
  metodoPago: SubMetodoVirtual | null;
  monto: number;
  transaccionId?: string;
}

export interface ResultadoReintentoPago {
  servicioId: string;
  estadoPago: 'pendiente' | 'pagado';
  metodoPago: SubMetodoVirtual;
  monto: number;
  pseURL?: string;
  transactionId?: string;
  key?: string;
  base64Qr?: string;
  expirationDate?: string;
}
