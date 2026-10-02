import { describe, it, expect, vi } from 'vitest';
import { OCRController } from './ocr.controller.js';
import type { ProcessIdImageUseCase } from '../application/process-id-image.use-case.js';
import type { OCRResult } from '../domain/extracted-id.entity.js';

describe('OCRController', () => {
  it('debe delegar la ejecución del archivo al caso de uso ProcessIdImageUseCase', async () => {
    const mockResult: OCRResult = {
      success: true,
      message: 'OK',
      data: {
        documentNumber: '12345678',
        names: 'ANA',
        lastNames: 'LOPEZ',
        documentType: 'YELLOW_CLASSIC',
      },
    };

    const mockUseCase = {
      execute: vi.fn().mockResolvedValue(mockResult),
    };

    const controller = new OCRController(mockUseCase as unknown as ProcessIdImageUseCase);
    const mockFile = {
      buffer: Buffer.from('img'),
      originalname: 'id.jpg',
      mimetype: 'image/jpeg',
      size: 500,
    } as Express.Multer.File;

    const response = await controller.processId(mockFile);

    expect(response).toEqual(mockResult);
    expect(mockUseCase.execute).toHaveBeenCalledWith(mockFile);
  });
});
