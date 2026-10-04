import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { ResultadoOCRTarjeta } from '../domain/tarjeta-propiedad.entity.js';
import { RuntGateway, TarjetaOCRGateway } from '../domain/vehiculos.gateway.js';

/**
 * Caso de uso: procesa la imagen de la tarjeta de propiedad
 * enviándola al microservicio OCR en Python y devuelve los datos extraídos.
 * Cuando se extrae la placa y la cédula (frente), se dispara automáticamente
 * la consulta al microservicio RUNT en segundo plano ("por debajo").
 */
@Injectable()
export class ProcesarTarjetaOCRUseCase {
  private readonly logger = new Logger(ProcesarTarjetaOCRUseCase.name);

  constructor(
    private readonly ocrGateway: TarjetaOCRGateway,
    private readonly runtGateway: RuntGateway,
  ) {}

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

    const resultado = await this.ocrGateway.extraerDesdeTarjeta(
      file.buffer,
      file.originalname || 'tarjeta.jpg',
      file.mimetype,
      lado,
    );

    // Consulta en segundo plano al RUNT: apenas se tiene placa y cédula del propietario
    const placa = resultado.datos?.placa;
    const cedula = resultado.datos?.cedulaPropietario;

    if (placa && cedula) {
      try {
        this.logger.log(
          `🔍 [RUNT en segundo plano] Disparando consulta automática para Placa='${placa}', Cédula='${cedula}'...`,
        );
        const runtJob = await this.runtGateway.consultarVehiculo(placa, cedula);
        resultado.runtJobId = runtJob.jobId;
        resultado.runtEstado = runtJob.estado;
        this.logger.log(
          `✅ [RUNT en segundo plano] Trabajo ${runtJob.jobId} encolado exitosamente.`,
        );
      } catch (err) {
        this.logger.warn(
          `⚠️ [RUNT en segundo plano] No se pudo encolar automáticamente la consulta al RUNT: ${(err as Error).message}`,
        );
        resultado.runtJobId = null;
        resultado.runtEstado = null;
      }
    }

    return resultado;
  }
}
