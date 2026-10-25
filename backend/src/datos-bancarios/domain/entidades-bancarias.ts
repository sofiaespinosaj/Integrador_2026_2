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

export const TIPOS_DOCUMENTO = ['CC', 'CE', 'NIT', 'PP', 'PEP'] as const;
export type TipoDocumentoBancario = (typeof TIPOS_DOCUMENTO)[number];

export const TIPOS_CUENTA = ['Ahorros', 'Corriente', 'Deposito_Bajo_Monto'] as const;
export type TipoCuentaBancaria = (typeof TIPOS_CUENTA)[number];

export const ESTADOS_VERIFICACION_BANCARIA = [
  'sin_registrar',
  'pendiente',
  'aprobado',
] as const;
export type EstadoVerificacionBancaria = (typeof ESTADOS_VERIFICACION_BANCARIA)[number];
