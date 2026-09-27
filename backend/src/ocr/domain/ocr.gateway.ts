import type { OCRResult } from './extracted-id.entity.js';

export abstract class OCRGateway {
  abstract extractFromImage(fileBuffer: Buffer, filename: string, mimetype: string): Promise<OCRResult>;
}
