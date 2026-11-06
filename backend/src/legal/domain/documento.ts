import type { Rol } from '../../auth/domain/rol.js';

// Mismos tipos que el CHECK de documentos_legales (design.md §4).
export const TIPOS_DOCUMENTO = [
  'terminos',
  'terminos_conductor',
  'privacidad',
  'aviso',
  'biometria',
  'antecedentes',
  'servicio',
  'chat',
] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

// El aviso de privacidad se muestra, pero no se acepta.
export const TIPOS_ACEPTABLES = TIPOS_DOCUMENTO.filter((t) => t !== 'aviso') as Exclude<TipoDocumento, 'aviso'>[];
export type TipoAceptable = Exclude<TipoDocumento, 'aviso'>;

// Documentos que se aceptan al registrarse y que se exigen de nuevo si cambian (re-aceptación, RF-12).
// `biometria`, `servicio` y `chat` no están aquí: se piden en su momento (verificación, primera solicitud y apertura del chat).
export const DOCUMENTOS_REGISTRO: Record<Rol, readonly TipoAceptable[]> = {
  cliente: ['terminos', 'privacidad'],
  conductor: ['terminos_conductor', 'privacidad', 'antecedentes'],
  lavadero: ['terminos', 'privacidad'],
  admin: [],
};

// Qué puede aceptar cada rol con POST /aceptaciones (RF-32).
export const ACEPTABLES_POR_ROL: Record<Rol, readonly TipoAceptable[]> = {
  cliente: [...DOCUMENTOS_REGISTRO.cliente, 'biometria', 'servicio', 'chat'],
  conductor: [...DOCUMENTOS_REGISTRO.conductor, 'biometria'],
  lavadero: [...DOCUMENTOS_REGISTRO.lavadero],
  admin: ['privacidad'],
};

export interface Documento {
  tipo: TipoDocumento;
  slug: string;
  titulo: string;
  version: string;
  vigenteDesde: string;
}

export interface DocumentoConContenido extends Documento {
  contenido: string;
}

export interface Aceptacion {
  tipo: TipoAceptable;
  version: string;
  aceptadoAt: string;
}
