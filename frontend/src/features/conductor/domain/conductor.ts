import type { AuthUser } from '@/features/auth/domain/tipos';

export type EstadoLicencia = 'sin_registrar' | 'en_revision' | 'aprobado' | 'rechazado';

export interface InfoEstadoLicencia {
  estado: EstadoLicencia;
  etiqueta: string;
  colorTexto: string;
  colorFondo: string;
  colorBorde: string;
  icono: string;
  descripcion: string;
}

/**
 * Determina el estado de la licencia del conductor a partir de la información del usuario autenticado.
 * - 'sin_registrar': Cuando aún no se ha escaneado o subido la licencia oficial.
 * - 'en_revision': Cuando el conductor ya subió la licencia y está a la espera de las validaciones de RUNT, SIMIT y Policía.
 * - 'aprobado': Validada con éxito y antecedentes aprobados.
 * - 'rechazado': Presentó inconsistencias o rechazo.
 */
export function obtenerEstadoLicencia(user?: AuthUser | null): InfoEstadoLicencia {
  const estadoVerificacion = user?.estadoVerificacion;
  const tieneLicenciaRegistrada = Boolean(
    user?.fotoLicenciaUrl ||
      (user?.numeroLicencia && (!user?.documentNumber || user?.numeroLicencia !== user?.documentNumber)),
  );

  if (estadoVerificacion === 'aprobado') {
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

  if (estadoVerificacion === 'rechazado' && tieneLicenciaRegistrada) {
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

  if ((estadoVerificacion === 'pendiente' || !estadoVerificacion) && tieneLicenciaRegistrada) {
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
