import { api } from '@/core/api/client';

// Mismos tipos que la API (HU32, design.md §4).
export type TipoDocumento =
  | 'terminos'
  | 'terminos_conductor'
  | 'privacidad'
  | 'aviso'
  | 'biometria'
  | 'antecedentes'
  | 'servicio';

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

// Versiones vigentes (GET /legal, público).
export async function listarDocumentos(): Promise<Documento[]> {
  const { data } = await api.get<Documento[]>('/legal');
  return data;
}

// Un documento vigente con su texto en Markdown (GET /legal/:slug, público).
export async function obtenerDocumento(slug: string): Promise<DocumentoConContenido> {
  const { data } = await api.get<DocumentoConContenido>(`/legal/${encodeURIComponent(slug)}`);
  return data;
}

// Enlace al mismo documento en el sitio público, si la app lo conoce (EXPO_PUBLIC_LEGAL_URL, T19).
export function urlPublica(slug: string): string | null {
  const base = process.env.EXPO_PUBLIC_LEGAL_URL?.replace(/\/+$/, '');
  return base ? `${base}/${slug}` : null;
}
