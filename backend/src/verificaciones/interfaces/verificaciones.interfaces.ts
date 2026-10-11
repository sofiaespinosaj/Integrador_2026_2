export type FuenteVerificacion = 'simit' | 'runt' | 'policia';

export type ResultadoVerificacion = 'aprobado' | 'con_hallazgos' | 'error_consulta';

export interface VerificacionDetalleFuente {
  fuente: FuenteVerificacion;
  resultado: ResultadoVerificacion;
  detalle: string;
  evidencia_url?: string | null;
  consultado_at: string;
  job_id?: string;
}

export interface ResultadoOrquestacion {
  conductor_id: string;
  cedula: string;
  estado_consolidado: 'verificado' | 'pendiente';
  disponibilidad_asignada: 'inactivo';
  todas_aprobadas: boolean;
  fuentes: {
    policia: VerificacionDetalleFuente;
    simit: VerificacionDetalleFuente;
    runt: VerificacionDetalleFuente;
  };
  notificaciones_enviadas: {
    conductor_email?: boolean;
    admin_alerta_email?: boolean;
  };
  timestamp: string;
}

export interface AntiCaptchaCreateTaskResponse {
  errorId: number;
  errorCode?: string;
  errorDescription?: string;
  taskId?: number;
}

export interface AntiCaptchaGetTaskResultResponse {
  errorId: number;
  errorCode?: string;
  errorDescription?: string;
  status: 'processing' | 'ready';
  solution?: {
    gRecaptchaResponse?: string;
    text?: string;
  };
}

export interface PoliciaConsultaResult {
  resultado: ResultadoVerificacion;
  detalle: string;
  evidencia_url?: string | null;
  screenshot_base64?: string;
  consultado_at: string;
}
