export type TipoDocumento = 'YELLOW_CLASSIC' | 'DIGITAL_POLYCARBONATE' | 'UNKNOWN';

export interface DatosExtraidos {
  documentNumber: string | null;
  names: string | null;
  lastNames: string | null;
  documentType: TipoDocumento;
  birthDate?: string | null;
  bloodType?: string | null;
  expeditionDate?: string | null;
  expeditionPlace?: string | null;
  gender?: string | null;
  confidence?: number;
}

export interface ResultadoOCR {
  success: boolean;
  message: string;
  data: DatosExtraidos | null;
  rawText?: string[];
}
