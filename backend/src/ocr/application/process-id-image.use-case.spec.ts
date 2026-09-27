import { BadRequestException } from '@nestjs/common';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { OCRGateway } from '../domain/ocr.gateway.js';
import { ProcessIdImageUseCase } from './process-id-image.use-case.js';
import type { OCRResult } from '../domain/extracted-id.entity.js';

describe('ProcessIdImageUseCase', () => {
  let gateway: { extractFromImage: ReturnType<typeof vi.fn> };
  let useCase: ProcessIdImageUseCase;

  const MOCK_RESULT: OCRResult = {
    success: true,
    message: 'Datos de la cédula extraídos exitosamente.',
    data: {
      documentNumber: '1032456789',
      names: 'JUAN CARLOS',
      lastNames: 'PEREZ GOMEZ',
      documentType: 'YELLOW_CLASSIC',
      confidence: 0.99,
    },
    rawText: ['REPUBLICA DE COLOMBIA', 'CEDULA DE CIUDADANIA'],
  };

  beforeEach(() => {
    gateway = {
      extractFromImage: vi.fn().mockResolvedValue(MOCK_RESULT),
    };
    useCase = new ProcessIdImageUseCase(gateway as unknown as OCRGateway);
  });

  it('debe procesar exitosamente un archivo de imagen válido', async () => {
    const mockFile = {
      buffer: Buffer.from('fake-image-bytes'),
      originalname: 'cedula.jpg',
      mimetype: 'image/jpeg',
      size: 1024 * 100,
    } as Express.Multer.File;

    const result = await useCase.execute(mockFile);

    expect(result).toEqual(MOCK_RESULT);
    expect(gateway.extractFromImage).toHaveBeenCalledWith(
      mockFile.buffer,
      'cedula.jpg',
      'image/jpeg',
    );
  });

  it('debe lanzar BadRequestException si el archivo no está presente o no tiene buffer', async () => {
    await expect(useCase.execute(undefined)).rejects.toThrow(BadRequestException);
    await expect(useCase.execute({} as Express.Multer.File)).rejects.toThrow(BadRequestException);
    expect(gateway.extractFromImage).not.toHaveBeenCalled();
  });

  it('debe lanzar BadRequestException si el tipo de archivo no es permitido', async () => {
    const pdfFile = {
      buffer: Buffer.from('pdf-content'),
      originalname: 'document.pdf',
      mimetype: 'application/pdf',
      size: 1024,
    } as Express.Multer.File;

    await expect(useCase.execute(pdfFile)).rejects.toThrow(BadRequestException);
    expect(gateway.extractFromImage).not.toHaveBeenCalled();
  });

  it('debe lanzar BadRequestException si el tamaño del archivo supera 5MB', async () => {
    const largeFile = {
      buffer: Buffer.from('large-image'),
      originalname: 'large.png',
      mimetype: 'image/png',
      size: 6 * 1024 * 1024, // 6MB
    } as Express.Multer.File;

    await expect(useCase.execute(largeFile)).rejects.toThrow(BadRequestException);
    expect(gateway.extractFromImage).not.toHaveBeenCalled();
  });
});
