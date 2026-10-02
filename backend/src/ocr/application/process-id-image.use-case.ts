import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { OCRResult } from '../domain/extracted-id.entity.js';
import { OCRGateway } from '../domain/ocr.gateway.js';

@Injectable()
export class ProcessIdImageUseCase {
  private readonly logger = new Logger(ProcessIdImageUseCase.name);

  constructor(private readonly ocrGateway: OCRGateway) {}

  async execute(file: Express.Multer.File | undefined): Promise<OCRResult> {
    if (!file || !file.buffer) {
      throw new BadRequestException('Debe proporcionar un archivo de imagen válido.');
    }

    const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        `Formato de archivo no soportado (${file.mimetype}). Solo se admiten JPG, PNG y WEBP.`,
      );
    }

    // Límite de tamaño: 5 MB
    const maxSizeInBytes = 5 * 1024 * 1024;
    if (file.size > maxSizeInBytes) {
      throw new BadRequestException('La imagen no debe superar los 5MB.');
    }

    // Sin el nombre del archivo: lo elige la persona y puede traer datos personales (H-6).
    this.logger.log(`Enviando imagen (${file.size} bytes) al microservicio de OCR...`);
    return this.ocrGateway.extractFromImage(file.buffer, file.originalname || 'document.jpg', file.mimetype);
  }
}
