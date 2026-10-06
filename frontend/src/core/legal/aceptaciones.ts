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
  // Fecha y hora en que aceptó la versión vigente (HU28); nulo si no la aceptó.
  aceptadoAt: string | null;
}

// Lo que devuelve POST /aceptaciones: la aceptación registrada, con la versión vigente que puso el servidor.
export interface AceptacionRegistrada {
  tipo: TipoDocumento;
  version: string;
  aceptadoAt: string;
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

// Acepta la versión vigente; la versión la pone la API (RF-31). `version` (HU28) es OPCIONAL: la que la persona vio;
// si ya no es la vigente la API responde 409 y no registra nada. Sin `version` el cuerpo es exactamente `{ tipo }`
// (registro, autorización biométrica y re-aceptación siguen igual).
export async function aceptar(tipo: TipoDocumento, version?: string): Promise<AceptacionRegistrada> {
  const cuerpo = version === undefined ? { tipo } : { tipo, version };
  const { data } = await api.post<AceptacionRegistrada>('/aceptaciones', cuerpo);
  return data;
}
