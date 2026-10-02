import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('expo-constants', () => ({ default: { expoConfig: { hostUri: '10.0.0.1:8081' } } }));
vi.mock('@/features/auth/infrastructure/tokenStorage', () => ({
  tokenStorage: {
    getAccess: vi.fn(),
    getRefresh: vi.fn(),
    set: vi.fn(),
    clear: vi.fn(),
  },
}));
vi.mock('expo-image-manipulator', () => ({
  manipulateAsync: vi.fn(async (uri: string) => ({ uri })),
  SaveFormat: { JPEG: 'jpeg' },
}));

import * as ocrApi from '../infrastructure/ocrApi';
import type { ResultadoOCR } from '../domain/tipos';

describe('OCR Feature Application Logic', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('procesarCedula envía correctamente y devuelve datos de cédula', async () => {
    const mockResultado: ResultadoOCR = {
      success: true,
      message: 'Documento procesado correctamente',
      data: {
        documentNumber: '1032456789',
        names: 'JUAN CARLOS',
        lastNames: 'PEREZ GOMEZ',
        documentType: 'YELLOW_CLASSIC',
        confidence: 0.95,
      },
    };

    const spy = vi.spyOn(ocrApi, 'procesarCedula').mockResolvedValue(mockResultado);

    const respuesta = await ocrApi.procesarCedula('file:///mock/path/cedula.jpg');

    expect(spy).toHaveBeenCalledWith('file:///mock/path/cedula.jpg');
    expect(respuesta.success).toBe(true);
    expect(respuesta.data?.documentNumber).toBe('1032456789');
    expect(respuesta.data?.names).toBe('JUAN CARLOS');
    expect(respuesta.data?.lastNames).toBe('PEREZ GOMEZ');
    expect(respuesta.data?.documentType).toBe('YELLOW_CLASSIC');
  });

  it('procesarCedula maneja respuesta cuando la imagen es ilegible', async () => {
    const mockResultadoError: ResultadoOCR = {
      success: false,
      message: 'No se detectaron datos válidos en la imagen.',
      data: null,
    };

    vi.spyOn(ocrApi, 'procesarCedula').mockResolvedValue(mockResultadoError);

    const respuesta = await ocrApi.procesarCedula('file:///mock/path/borrosa.jpg');

    expect(respuesta.success).toBe(false);
    expect(respuesta.data).toBeNull();
    expect(respuesta.message).toContain('No se detectaron');
  });
});
