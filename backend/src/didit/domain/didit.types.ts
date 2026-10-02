export interface DiditCreateSessionResponse {
  session_id: string;
  url: string;
  workflow_id?: string;
  vendor_data?: string;
}

export interface DiditExtractedData {
  first_name?: string;
  last_name?: string;
  nombre?: string;
  apellido?: string;
  document_number?: string;
  personal_number?: string;
  cedula?: string;
  date_of_birth?: string;
  fecha_nacimiento?: string;
  date_of_issue?: string;
  fecha_expedicion?: string;
  place_of_issue?: string;
  lugar_expedicion?: string;
  blood_type?: string;
  tipo_sangre?: string;
  gender?: string;
  sexo?: string;
  document_front_image?: string;
  document_back_image?: string;
  selfie_image?: string;
  foto_cedula_url?: string;
  reconocimiento_facial_url?: string;
  [key: string]: unknown;
}

export interface DiditSessionDecisionResponse {
  session_id: string;
  status?: string;
  decision?: string;
  extracted_data?: DiditExtractedData;
  document_images?: {
    front?: string;
    back?: string;
  };
  face_images?: {
    selfie?: string;
  };
  vendor_data?: string;
  created_at?: string;
  [key: string]: unknown;
}

export interface VerifyStatusDto {
  session_id: string;
}

export interface VerifyStatusResponse {
  session_id: string;
  resultado: 'aprobado' | 'rechazado' | 'revision_manual' | 'no_iniciado' | 'en_proceso';
  mensaje: string;
  datos_actualizados?: Record<string, unknown>;
}
