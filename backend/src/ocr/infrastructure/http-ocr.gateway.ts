import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ExtractedIdData, OCRResult } from '../domain/extracted-id.entity.js';
import { OCRGateway } from '../domain/ocr.gateway.js';

interface PythonServiceResponse {
  success: boolean;
  message: string;
  data: {
    document_number: string | null;
    names: string | null;
    last_names: string | null;
    birth_date: string | null;
    blood_type: string | null;
    expedition_date: string | null;
    expedition_place: string | null;
    gender?: string | null;
    document_type: 'YELLOW_CLASSIC' | 'DIGITAL_POLYCARBONATE' | 'UNKNOWN';
    confidence?: number;
  } | null;
  raw_text?: string[];
}

@Injectable()
export class HttpOCRGateway implements OCRGateway {
  private readonly logger = new Logger(HttpOCRGateway.name);
  private readonly ocrServiceUrl: string;

  constructor(configService: ConfigService) {
    this.ocrServiceUrl = configService.get<string>('OCR_SERVICE_URL', 'http://localhost:8000').replace(/\/+$/, '');
  }

  async extractFromImage(fileBuffer: Buffer, filename: string, mimetype: string): Promise<OCRResult> {
    const targetUrl = `${this.ocrServiceUrl}/api/v1/extract-id`;

    try {
      const formData = new FormData();
      const blob = new Blob([new Uint8Array(fileBuffer)], { type: mimetype });
      formData.append('file', blob, filename);

      const response = await fetch(targetUrl, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        // Sin el cuerpo: puede traer el texto leído de la cédula (H-6).
        this.logger.error(`Error de respuesta desde el microservicio OCR (${response.status})`);
        throw new BadGatewayException('El microservicio de OCR devolvió un error al procesar la imagen.');
      }

      const result = (await response.json()) as PythonServiceResponse;

      let mappedData: ExtractedIdData | null = null;
      if (result.data) {
        mappedData = {
          documentNumber: result.data.document_number,
          names: result.data.names,
          lastNames: result.data.last_names,
          birthDate: result.data.birth_date,
          bloodType: result.data.blood_type,
          expeditionDate: result.data.expedition_date,
          expeditionPlace: result.data.expedition_place,
          gender: result.data.gender || null,
          documentType: result.data.document_type || 'UNKNOWN',
          confidence: result.data.confidence,
        };
        this.logger.log(`OCR completado: ${mappedData.documentType}, confianza ${mappedData.confidence ?? 'sin dato'}`);
      }

      return {
        success: result.success,
        message: result.message,
        data: mappedData,
        rawText: result.raw_text,
      };
    } catch (error) {
      if (error instanceof BadGatewayException) {
        throw error;
      }
      this.logger.error(`Fallo en la comunicación con el microservicio OCR (${targetUrl}): ${(error as Error).message}`);
      throw new BadGatewayException(
        'No se pudo establecer conexión con el microservicio de OCR. Asegúrese de que esté en ejecución.',
      );
    }
  }
}
