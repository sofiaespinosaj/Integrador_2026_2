import {
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Public } from '../../auth/presentation/decorators/public.decorator.js';
import { ProcessIdImageUseCase } from '../application/process-id-image.use-case.js';
import type { OCRResult } from '../domain/extracted-id.entity.js';

@Controller('ocr')
export class OCRController {
  constructor(private readonly processIdImageUseCase: ProcessIdImageUseCase) {}

  /**
   * Endpoint para recibir la foto de la cédula y extraer datos.
   * Es una ruta pública para permitir el escaneo durante el registro.
   */
  @Post('process-id')
  @HttpCode(HttpStatus.OK)
  @Public()
  @UseInterceptors(FileInterceptor('file'))
  async processId(@UploadedFile() file: Express.Multer.File): Promise<OCRResult> {
    return this.processIdImageUseCase.execute(file);
  }
}
