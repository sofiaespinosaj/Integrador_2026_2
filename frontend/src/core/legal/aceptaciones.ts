import { api } from '@/core/api/client';
import type { TipoDocumento } from './documentos';

export interface DocumentoPendiente {
  tipo: TipoDocumento;
  slug: string;
  titulo: string;
  versionVigente: string;
  // null si nunca aceptó ninguna versión de ese documento.
  versionAceptada: string | null;
}

export interface EstadoAceptacion {
  aceptada: boolean;
  versionVigente: string;
  versionAceptada: string | null;
}

// Documentos del registro cuya versión vigente falta aceptar (HU32, RF-12).
export async function obtenerPendientes(): Promise<DocumentoPendiente[]> {
  const { data } = await api.get<DocumentoPendiente[]>('/aceptaciones/pendientes');
  return data;
}

export async function estadoAceptacion(tipo: TipoDocumento): Promise<EstadoAceptacion> {
  const { data } = await api.get<EstadoAceptacion>('/aceptaciones/estado', { params: { tipo } });
  return data;
}

// Acepta la versión vigente; la versión la pone la API (RF-31).
export async function aceptar(tipo: TipoDocumento): Promise<void> {
  await api.post('/aceptaciones', { tipo });
}
