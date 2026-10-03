import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { ResultadoOCRTarjeta } from '../domain/tarjeta-propiedad.entity.js';
import { TarjetaOCRGateway } from '../domain/vehiculos.gateway.js';

/**
 * Caso de uso: procesa la imagen de la tarjeta de propiedad
 * enviándola al microservicio OCR en Python y devuelve los datos extraídos.
 * La validación biométrica previa se garantiza a nivel de guard en el controller.
 */
@Injectable()
export class ProcesarTarjetaOCRUseCase {
  private readonly logger = new Logger(ProcesarTarjetaOCRUseCase.name);

  constructor(private readonly ocrGateway: TarjetaOCRGateway) {}

  async execute(
    file: Express.Multer.File | undefined,
    lado?: string,
  ): Promise<ResultadoOCRTarjeta> {
    if (!file?.buffer) {
      throw new BadRequestException('Debe proporcionar un archivo de imagen válido.');
    }

    const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        `Formato no soportado (${file.mimetype}). Solo se admiten JPG, PNG y WEBP.`,
      );
    }

    const maxSize = 5 * 1024 * 1024; // 5 MB
    if (file.size > maxSize) {
      throw new BadRequestException('La imagen no debe superar los 5 MB.');
    }

    this.logger.log(
      `Enviando imagen (${file.size} bytes, lado=${lado ?? 'auto'}) al OCR de tarjeta de propiedad...`,
    );
    return this.ocrGateway.extraerDesdeTarjeta(
      file.buffer,
      file.originalname || 'tarjeta.jpg',
      file.mimetype,
      lado,
    );
  }
}
