import {
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { RequiereAceptacion } from '../../legal/presentation/decorators/requiere-aceptacion.decorator.js';
import { ProcessIdImageUseCase } from '../application/process-id-image.use-case.js';
import type { OCRResult } from '../domain/extracted-id.entity.js';

@Controller('ocr')
export class OCRController {
  constructor(private readonly processIdImageUseCase: ProcessIdImageUseCase) {}

  /**
   * Endpoint para recibir la foto de la cédula y extraer datos.
   * Exige sesión y la autorización biométrica vigente (RF-16). Los guards corren antes que
   * el interceptor, así que sin autorización la imagen no se procesa ni llega al OCR.
   */
  @Post('process-id')
  @HttpCode(HttpStatus.OK)
  @RequiereAceptacion('biometria')
  @UseInterceptors(FileInterceptor('file'))
  async processId(@UploadedFile() file: Express.Multer.File): Promise<OCRResult> {
    return this.processIdImageUseCase.execute(file);
  }
}
