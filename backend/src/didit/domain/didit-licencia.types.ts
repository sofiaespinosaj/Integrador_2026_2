export interface LicenciaExtraidaData {
  numero_licencia: string;
  fecha_expedicion?: string;
  fecha_vencimiento: string;
  categorias: string[];
  categoria_vigencias?: Record<string, string>;
  foto_frontal_url?: string;
  foto_reverso_url?: string;
  tipo_documento?: string;
  pais_emisor?: string;
  pais_emisor_nombre?: string;
  nombre?: string;
  apellidos?: string;
}

export type ResultadoVerificacionLicencia =
  | 'aprobado'
  | 'rechazado'
  | 'en_proceso'
  | 'no_iniciado';

export interface VerifyLicenciaStatusResponse {
  session_id: string;
  resultado: ResultadoVerificacionLicencia;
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
