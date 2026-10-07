import { api } from '@/core/api/client';
import type { DiditSessionInfo } from './didit-api';

export interface CategoriaLicenciaInfo {
  codigo: string;
  nombre: string;
  servicio: string;
  es_apta_automovil: boolean;
  fecha_vigencia_categoria?: string;
}

export interface DiditLicenciaVerifyResult {
  session_id: string;
  resultado: 'aprobado' | 'rechazado' | 'en_proceso' | 'no_iniciado';
  mensaje: string;
  datos_licencia?: {
    numero_licencia: string;
    fecha_vencimiento: string;
    categorias: string[];
    estado_verificacion: string;
    estado_disponibilidad: string;
  };
  motivo_rechazo?: string;
}

export interface ConductorLicenciaDetalleResponse {
  conductor_id: string;
  cedula: string;
  estado_verificacion: 'sin_registrar' | 'pendiente' | 'aprobado' | 'rechazado';
  estado_disponibilidad: 'disponible' | 'no_disponible' | 'bloqueado';
  licencia: {
    id: string;
    conductor_id: string;
    numero_licencia: string;
    fecha_expedicion?: string;
    fecha_vencimiento: string;
    foto_frontal_url?: string;
    foto_reverso_url?: string;
    estado: 'pendiente' | 'aprobada' | 'rechazada';
    motivo_rechazo?: string;
    created_at: string;
    updated_at: string;
    categorias: CategoriaLicenciaInfo[];
  } | null;
}

/**
 * Crea una sesión en Didit con el workflow específico de licencia de conducción (HU04).
 */
export async function iniciarSesionLicenciaDidit(): Promise<DiditSessionInfo> {
  const { data } = await api.post<DiditSessionInfo>('/didit/licencia/session');
  return data;
}

/**
 * Consulta y sincroniza el estado de la sesión de licencia en Didit.
 */
export async function verificarEstadoLicenciaDidit(
  sessionId: string,
): Promise<DiditLicenciaVerifyResult> {
  const { data } = await api.post<DiditLicenciaVerifyResult>('/didit/licencia/verify-status', {
    session_id: sessionId,
  });
  return data;
}

/**
 * Consulta el detalle completo de la licencia y sus categorías para el perfil del conductor.
 */
export async function consultarDetalleLicencia(): Promise<ConductorLicenciaDetalleResponse> {
  const { data } = await api.get<ConductorLicenciaDetalleResponse>('/didit/licencia/detalle');
  return data;
}

/**
 * Actualiza el estado de disponibilidad del conductor en el servidor ('disponible' | 'inactivo').
 * Requiere que la licencia de conducción esté aprobada en la base de datos.
 */
export async function actualizarDisponibilidadConductor(
  enLinea: boolean,
): Promise<{ success: boolean; estado_disponibilidad: string }> {
  const { data } = await api.patch<{ success: boolean; estado_disponibilidad: string }>(
    '/didit/licencia/disponibilidad',
    { en_linea: enLinea },
  );
  return data;
}

