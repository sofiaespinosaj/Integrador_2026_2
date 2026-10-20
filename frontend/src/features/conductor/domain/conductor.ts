import type { AuthUser } from '@/features/auth/domain/tipos';
import type { ConductorLicenciaDetalleResponse } from '@/features/didit/infrastructure/didit-licencia-api';

export type EstadoLicencia = 'sin_registrar' | 'en_revision' | 'aprobado' | 'rechazado';

export type IconoLicencia =
  | 'check-decagram'
  | 'alert-circle'
  | 'clock-outline'
  | 'card-account-details-outline';

export interface InfoEstadoLicencia {
  estado: EstadoLicencia;
  etiqueta: string;
  colorTexto: string;
  colorFondo: string;
  colorBorde: string;
  icono: IconoLicencia;
  descripcion: string;
}

/**
 * Determina el estado de la licencia del conductor a partir de la información del usuario
 * y/o la consulta en tiempo real del detalle de licencia de la BD (Didit / RUNT / SIMIT).
 * - 'sin_registrar': Cuando aún no se ha escaneado o subido la licencia oficial.
 * - 'en_revision': Cuando el conductor ya subió la licencia y está a la espera de las validaciones de RUNT, SIMIT y Policía.
 * - 'aprobado': Validada con éxito y antecedentes aprobados.
 * - 'rechazado': Presentó inconsistencias o rechazo.
 */
export function obtenerEstadoLicencia(
  user?: AuthUser | null,
  detalleLicencia?: ConductorLicenciaDetalleResponse | null,
): InfoEstadoLicencia {
  // 1. Prioridad al estado devuelto en tiempo real por la BD
  const estVerif = detalleLicencia?.estado_verificacion || user?.estadoVerificacion;
  const lic = detalleLicencia?.licencia;

  // 2. Determinar si hay una licencia registrada (en BD o en el perfil del usuario)
  const tieneLicenciaRegistrada = Boolean(
    lic ||
      user?.fotoLicenciaUrl ||
      user?.numeroLicencia ||
      (estVerif && estVerif !== 'sin_registrar'),
  );

  // CASO 1: Aprobado / Verificado
  const esVerificado =
    estVerif === 'aprobado' ||
    estVerif === 'verificado' ||
    lic?.estado === 'aprobada' ||
    lic?.estado === 'verificado';

  if (esVerificado) {
    return {
      estado: 'aprobado',
      etiqueta: 'Verificado',
      colorTexto: '#007550',
      colorFondo: '#E8F5E9',
      colorBorde: '#A5D6A7',
      icono: 'check-decagram',
      descripcion: 'Licencia validada y antecedentes aprobados.',
    };
  }

  // CASO 2: Rechazado
  if (estVerif === 'rechazado' || lic?.estado === 'rechazada') {
    return {
      estado: 'rechazado',
      etiqueta: 'Rechazado',
      colorTexto: '#C62828',
      colorFondo: '#FFEBEE',
      colorBorde: '#FFCDD2',
      icono: 'alert-circle',
      descripcion: 'Se encontraron inconsistencias en la validación de tu licencia.',
    };
  }

  // CASO 3: En revisión (pendiente de validación ante RUNT / SIMIT)
  if (
    estVerif === 'pendiente' ||
    lic?.estado === 'pendiente' ||
    tieneLicenciaRegistrada
  ) {
    return {
      estado: 'en_revision',
      etiqueta: 'En revisión',
      colorTexto: '#B78103',
      colorFondo: '#FFF9E6',
      colorBorde: '#FFE082',
      icono: 'clock-outline',
      descripcion: 'Tu licencia está en proceso de validación con RUNT y antecedentes.',
    };
  }

  // CASO 4: Sin registrar
  return {
    estado: 'sin_registrar',
    etiqueta: 'Sin registrar',
    colorTexto: '#5B6B7F',
    colorFondo: '#F0F4F8',
    colorBorde: '#D6E4F5',
    icono: 'card-account-details-outline',
    descripcion: 'Aún no has escaneado tu licencia de conducción.',
  };
}

// Estados en los que el conductor tiene un servicio en curso (de la asignación a la entrega del vehículo).
export const ESTADOS_EN_CURSO_CONDUCTOR = [
  'conductor_asignado',
  'en_camino_recogida',
  'inspeccion_inicial',
  'en_camino_lavadero',
  'en_lavadero',
  'lavado_en_proceso',
  'lavado_terminado',
  'en_camino_regreso',
] as const;

// HU29: a qué servicio se liga una posición del GPS. Solo a uno en curso: si el cliente lo canceló (o no hay servicio), la
// posición se guarda sin servicio. El conductor sigue en línea y disponible.
export function idServicioParaUbicacion(servicio: { id: string; estado: string } | null | undefined): string | undefined {
  if (!servicio) return undefined;
  return (ESTADOS_EN_CURSO_CONDUCTOR as readonly string[]).includes(servicio.estado) ? servicio.id : undefined;
}
