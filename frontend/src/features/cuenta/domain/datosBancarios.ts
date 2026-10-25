export const BANCOS_COLOMBIA = [
  'Bancolombia',
  'Nequi',
  'Daviplata',
  'Davivienda',
  'Banco de Bogotá',
  'BBVA Colombia',
  'Nu Colombia',
  'Lulo Bank',
  'Banco de Occidente',
  'Banco Popular',
  'Banco AV Villas',
  'Scotiabank Colpatria',
  'Banco Caja Social',
  'Itaú',
  'Dale',
  'Ualá',
  'Banco Falabella',
  'Banco Pichincha',
  'Banco Serfinanza',
  'Banco Coopcentral',
] as const;

export type BancoColombia = (typeof BANCOS_COLOMBIA)[number];

export const TIPOS_CUENTA = [
  { id: 'Ahorros', etiqueta: 'Cuenta de Ahorros' },
  { id: 'Corriente', etiqueta: 'Cuenta Corriente' },
  { id: 'Deposito_Bajo_Monto', etiqueta: 'Depósito de Bajo Monto (Nequi / Daviplata)' },
] as const;

export type EstadoVerificacionBancaria = 'sin_registrar' | 'pendiente' | 'aprobado';

export interface DatosBancariosRespuesta {
  registrado: boolean;
  titular_nombre: string;
  tipo_documento: string;
  numero_documento: string;
  banco: string;
  tipo_cuenta: string;
  numero_cuenta_mascara: string;
  correo_notificacion: string;
  tiene_certificacion: boolean;
  certificacion_url?: string | null;
  estado_verificacion: EstadoVerificacionBancaria;
  motivo_rechazo?: string | null;
  es_precargado?: boolean;
}

export interface RegistrarDatosBancariosPayload {
  titular_nombre: string;
  tipo_documento: string;
  numero_documento: string;
  banco: string;
  tipo_cuenta: string;
  numero_cuenta: string;
  confirmacion_cuenta: string;
  correo_notificacion: string;
}
