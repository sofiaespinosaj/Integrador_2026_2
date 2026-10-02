import { Module } from '@nestjs/common';
import { ProcessIdImageUseCase } from './application/process-id-image.use-case.js';
import { OCRGateway } from './domain/ocr.gateway.js';
import { HttpOCRGateway } from './infrastructure/http-ocr.gateway.js';
import { OCRController } from './presentation/ocr.controller.js';

@Module({
  controllers: [OCRController],
  providers: [
    ProcessIdImageUseCase,
    {
      provide: OCRGateway,
      useClass: HttpOCRGateway,
    },
  ],
  exports: [ProcessIdImageUseCase, OCRGateway],
})
export class OCRModule {}
