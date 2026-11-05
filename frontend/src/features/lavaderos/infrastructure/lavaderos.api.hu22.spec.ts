import { describe, expect, it, vi, beforeEach } from 'vitest';
import { api } from '@/core/api/client';
import { getMisGananciasLavadero } from './lavaderos.api';

vi.mock('expo-file-system/legacy', () => ({
  readAsStringAsync: vi.fn().mockResolvedValue('aGVsbG8='),
  EncodingType: { Base64: 'base64' },
}));

vi.mock('@/core/api/client', () => ({
  api: {
    get: vi.fn(),
  },
  mensajeDeError: vi.fn((err: any) => err?.message || 'Error desconocido'),
}));

vi.mock('@/features/auth/infrastructure/tokenStorage', () => ({
  tokenStorage: {
    getAccess: vi.fn().mockResolvedValue('fake-token'),
  },
}));

vi.mock('@/core/lib/supabase', () => ({
  obtenerSupabaseConToken: vi.fn().mockReturnValue({}),
}));

describe('lavaderos.api - HU22 Liquidaciones y Ganancias de Lavadero', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('consulta GET /lavaderos/mis-ganancias y retorna el resumen financiero', async () => {
    const mockGanancias = {
      saldoPendiente: 32000,
      saldoLiquidado: 48000,
      totalGanado: 80000,
      serviciosCompletados: 2,
      liquidaciones: [
        {
          id: 'liq-1',
          servicioId: 'svc-1',
          montoTotal: 40000,
          porcentajeLavadero: 40,
          montoNetoLavadero: 16000,
          estadoPagoLavadero: 'pendiente' as const,
          createdAt: '2026-11-04T12:00:00Z',
        },
      ],
    };

    vi.mocked(api.get).mockResolvedValueOnce({ data: mockGanancias } as any);

    const res = await getMisGananciasLavadero();

    expect(api.get).toHaveBeenCalledWith('/lavaderos/mis-ganancias');
    expect(res).toEqual(mockGanancias);
    expect(res.totalGanado).toBe(80000);
    expect(res.serviciosCompletados).toBe(2);
  });
});
