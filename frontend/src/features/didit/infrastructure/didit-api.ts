import { api } from '@/core/api/client';

export interface DiditSessionInfo {
  session_id: string;
  url: string;
  workflow_id?: string;
}

export interface DiditVerifyResult {
  session_id: string;
  resultado: 'aprobado' | 'rechazado' | 'revision_manual' | 'no_iniciado' | 'en_proceso';
  mensaje: string;
  datos_actualizados?: {
    nombre?: string;
    apellido?: string;
    cedula?: string;
    rostro_verificado?: boolean;
    rostro_verificado_at?: string;
  };
}

export async function iniciarSesionDidit(): Promise<DiditSessionInfo> {
  const { data } = await api.post<DiditSessionInfo>('/didit/session');
  return data;
}

export async function verificarEstadoDidit(sessionId: string): Promise<DiditVerifyResult> {
  const { data } = await api.post<DiditVerifyResult>('/didit/verify-status', {
    session_id: sessionId,
  });
  return data;
}
