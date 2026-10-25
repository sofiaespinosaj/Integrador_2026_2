import type {
  EstadoVerificacionBancaria,
} from './entidades-bancarias.js';

export interface DatosBancariosRespuesta {
  registrado: boolean;
  titular_nombre: string;
  tipo_documento: string;
  numero_documento: string;
  banco: string;
  tipo_cuenta: string;
  numero_cuenta_mascara: string;
  correo_notificacion: string;
  tiene_certificacion: boolean;
  certificacion_url?: string | null;
  estado_verificacion: EstadoVerificacionBancaria | string;
  motivo_rechazo?: string | null;
  es_precargado?: boolean;
}

