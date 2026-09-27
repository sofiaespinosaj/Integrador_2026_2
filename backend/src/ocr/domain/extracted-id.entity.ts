export type DocumentType = 'YELLOW_CLASSIC' | 'DIGITAL_POLYCARBONATE' | 'UNKNOWN';

export interface ExtractedIdData {
  documentNumber: string | null;
  names: string | null;
  lastNames: string | null;
  documentType: DocumentType;
  birthDate?: string | null;
  bloodType?: string | null;
  expeditionDate?: string | null;
  expeditionPlace?: string | null;
  gender?: string | null;
  confidence?: number;
}

export interface OCRResult {
  success: boolean;
  message: string;
  data: ExtractedIdData | null;
  rawText?: string[];
}
