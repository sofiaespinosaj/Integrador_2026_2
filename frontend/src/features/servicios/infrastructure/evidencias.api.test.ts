import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import { consultarEvidenciasCliente, type EvidenciaLavadoCliente } from './evidencias.api';

vi.mock('@/core/api/client', () => ({
  api: {
    get: vi.fn(),
  },
}));

describe('evidencias.api (HU17)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('consultarEvidenciasCliente llama a GET /servicios/:id/evidencias y devuelve las evidencias', async () => {
    const evidenciasMock: EvidenciaLavadoCliente[] = [
      {
        id: 'ev-1',
        servicioId: 'srv-123',
        tipo: 'foto',
        urlFirmada: 'https://storage.supabase.co/foto1.jpg',
        nota: 'Vehículo enjabonado',
        creadoAt: '2026-10-20T14:30:00Z',
      },
      {
        id: 'ev-2',
        servicioId: 'srv-123',
        tipo: 'video',
        urlFirmada: 'https://storage.supabase.co/video1.mp4',
        nota: 'Enjuague final',
        creadoAt: '2026-10-20T14:35:00Z',
      },
    ];

    (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: evidenciasMock });

    const resultado = await consultarEvidenciasCliente('srv-123');

    expect(api.get).toHaveBeenCalledWith('/servicios/srv-123/evidencias');
    expect(resultado).toEqual(evidenciasMock);
    expect(resultado).toHaveLength(2);
  });

  it('codifica correctamente el identificador de servicio en la URL', async () => {
    (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: [] });

    await consultarEvidenciasCliente('srv/con/caracteres especiales');

    expect(api.get).toHaveBeenCalledWith('/servicios/srv%2Fcon%2Fcaracteres%20especiales/evidencias');
  });

  it('propaga el error si la llamada HTTP falla', async () => {
    (api.get as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('Servicio no encontrado'));

    await expect(consultarEvidenciasCliente('no-existe')).rejects.toThrow('Servicio no encontrado');
  });
});
