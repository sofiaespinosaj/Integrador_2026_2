import { describe, it, expect, vi, beforeEach } from 'vitest';
import { api } from '@/core/api/client';
import {
  registrarLlegadaLavadero,
  iniciarLavadoServicio,
  optimizarEvidencia,
} from './conductor-lavadero.api';
import * as ImageManipulator from 'expo-image-manipulator';

vi.mock('@/core/api/client', () => ({
  api: {
    post: vi.fn(),
  },
}));

vi.mock('@/core/lib/supabase', () => ({
  obtenerSupabase: vi.fn(),
}));

vi.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: vi.fn(),
  launchCameraAsync: vi.fn(),
  launchImageLibraryAsync: vi.fn(),
}));

vi.mock('expo-image-manipulator', () => ({
  manipulateAsync: vi.fn(),
  SaveFormat: {
    JPEG: 'jpeg',
  },
}));


describe('conductor-lavadero.api', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('registrarLlegadaLavadero envía POST a /servicios/:id/llegada-lavadero', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: {
        resultado: 'cambiado',
        estado: 'en_lavadero',
      },
    });

    const res = await registrarLlegadaLavadero('srv-456');

    expect(api.post).toHaveBeenCalledWith('/servicios/srv-456/llegada-lavadero');
    expect(res).toEqual({
      resultado: 'cambiado',
      estado: 'en_lavadero',
    });
  });

  it('iniciarLavadoServicio envía POST a /servicios/:id/iniciar-lavado con las evidencias', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: {
        resultado: 'cambiado',
        estado: 'lavado_en_proceso',
        evidenciasRegistradas: 1,
      },
    });

    const evidencias = [
      {
        archivoUrl: 'https://storage.supabase.co/bucket/foto1.jpg',
        tipo: 'foto' as const,
        nota: 'Vehículo en bahía 1',
      },
    ];

    const res = await iniciarLavadoServicio('srv-456', evidencias);

    expect(api.post).toHaveBeenCalledWith('/servicios/srv-456/iniciar-lavado', {
      evidencias,
    });
    expect(res).toEqual({
      resultado: 'cambiado',
      estado: 'lavado_en_proceso',
      evidenciasRegistradas: 1,
    });
  });

  it('optimizarEvidencia redimensiona y comprime la imagen a formato JPEG', async () => {
    vi.mocked(ImageManipulator.manipulateAsync).mockResolvedValue({
      uri: 'file:///cache/optimized.jpg',
      width: 1200,
      height: 900,
    });

    const res = await optimizarEvidencia('file:///cache/original.jpg');

    expect(ImageManipulator.manipulateAsync).toHaveBeenCalledWith(
      'file:///cache/original.jpg',
      [{ resize: { width: 1200 } }],
      { compress: 0.8, format: 'jpeg' },
    );
    expect(res).toBe('file:///cache/optimized.jpg');
  });
});
