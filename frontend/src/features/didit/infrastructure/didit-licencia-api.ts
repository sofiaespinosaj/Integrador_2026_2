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
  estado_verificacion: 'sin_registrar' | 'pendiente' | 'aprobado' | 'verificado' | 'rechazado';
  estado_disponibilidad: 'disponible' | 'no_disponible' | 'bloqueado';
  licencia: {
    id: string;
    conductor_id: string;
    numero_licencia: string;
    fecha_expedicion?: string;
    fecha_vencimiento: string;
    foto_frontal_url?: string;
    foto_reverso_url?: string;
    estado: 'pendiente' | 'aprobada' | 'verificado' | 'rechazada';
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

export interface LiquidacionServicioResumen {
  monto_total: number;
  porcentaje_conductor: number;
  monto_neto_conductor: number;
  estado_pago_conductor: 'pendiente' | 'liquidado';
}

export interface ServicioActivoConductorDetalle {
  id: string;
  cliente_id: string;
  vehiculo_id: string;
  tipo_lavado_id: string;
  estado: string;
  direccion_recogida: string;
  latitud_recogida: number;
  longitud_recogida: number;
  direccion_entrega: string;
  latitud_entrega: number;
  longitud_entrega: number;
  fecha_hora_recogida: string;
  indicaciones_acceso?: string | null;
  notas?: string | null;
  created_at: string;
  precio?: number;
  lavadero_id?: string | null;
  vehiculos?: { placa?: string; marca?: string; linea?: string } | { placa?: string; marca?: string; linea?: string }[] | null;
  tipos_lavado?: { nombre?: string } | { nombre?: string }[] | null;
  clientes?: { nombre?: string; apellido?: string } | { nombre?: string; apellido?: string }[] | null;
  lavaderos?:
    | { nombre?: string; direccion?: string; latitud?: number | string; longitud?: number | string }
    | { nombre?: string; direccion?: string; latitud?: number | string; longitud?: number | string }[]
    | null;
  liquidaciones_servicio?: LiquidacionServicioResumen | LiquidacionServicioResumen[] | null;
}

export interface ServicioActivoConductorResponse {
  conductor_id: string;
  estado_disponibilidad: string;
  servicio: ServicioActivoConductorDetalle | null;
}

/**
 * Consulta el servicio activo asignado al conductor autenticado (HU11).
 */
export async function consultarServicioActivoConductor(): Promise<ServicioActivoConductorResponse> {
  const { data } = await api.get<ServicioActivoConductorResponse>('/didit/licencia/servicio-activo');
  return data;
}

/**
 * Envía la telemetría GPS del conductor al backend para persistir en `ubicaciones_conductor` (HU11).
 */
export async function registrarUbicacionConductor(datos: {
  latitud: number;
  longitud: number;
  servicio_id?: string;
}): Promise<{ success: boolean; desvioDetectado?: boolean; advertencia?: string | null }> {
  const { data } = await api.post<{ success: boolean; desvioDetectado?: boolean; advertencia?: string | null }>(
    '/didit/licencia/ubicacion',
    datos,
  );
  return data;
}

/**
 * Consulta el historial de servicios terminados o cancelados del conductor (HU23 / HU06).
 */
export async function consultarHistorialConductor(): Promise<{ servicios: ServicioActivoConductorDetalle[] }> {
  const { data } = await api.get<{ servicios: ServicioActivoConductorDetalle[] }>('/didit/licencia/servicios-historial');
  return { servicios: data?.servicios ?? [] };
}




