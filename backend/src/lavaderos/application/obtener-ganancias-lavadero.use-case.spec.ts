import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { ObtenerGananciasLavaderoUseCase } from './obtener-ganancias-lavadero.use-case.js';

describe('ObtenerGananciasLavaderoUseCase (HU22)', () => {
  let useCase: ObtenerGananciasLavaderoUseCase;
  let mockConfig: ConfigService;
  let mockSupabaseAdmin: any;

  beforeEach(() => {
    mockConfig = {
      getOrThrow: vi.fn((key: string) => {
        if (key === 'SUPABASE_URL') return 'https://test.supabase.co';
        if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'test-key';
        return '';
      }),
    } as unknown as ConfigService;

    useCase = new ObtenerGananciasLavaderoUseCase(mockConfig);
    mockSupabaseAdmin = (useCase as any).admin;
  });

  it('retorna ceros si el usuario no tiene un lavadero asociado', async () => {
    vi.spyOn(mockSupabaseAdmin, 'from').mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    });

    const res = await useCase.execute('usr-sin-lavadero');
    expect(res.totalGanado).toBe(0);
    expect(res.saldoPendiente).toBe(0);
    expect(res.saldoLiquidado).toBe(0);
    expect(res.serviciosCompletados).toBe(0);
    expect(res.liquidaciones).toEqual([]);
  });

  it('retorna ceros si ocurre un error al consultar las liquidaciones', async () => {
    vi.spyOn(mockSupabaseAdmin, 'from').mockImplementation(((table: string) => {
      if (table === 'lavaderos') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'lav-1' }, error: null }),
        } as any;
      }
      if (table === 'liquidaciones_servicio') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: null, error: { message: 'DB error' } }),
        } as any;
      }
      return {} as any;
    }) as any);

    const res = await useCase.execute('usr-lav-1');
    expect(res.totalGanado).toBe(0);
    expect(res.saldoPendiente).toBe(0);
    expect(res.liquidaciones).toEqual([]);
  });

  it('calcula y segrega correctamente saldos pendientes y liquidados del lavadero', async () => {
    vi.spyOn(mockSupabaseAdmin, 'from').mockImplementation(((table: string) => {
      if (table === 'lavaderos') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'lav-1' }, error: null }),
        } as any;
      }
      if (table === 'liquidaciones_servicio') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({
            data: [
              {
                id: 'liq-1',
                servicio_id: 'svc-1',
                monto_total: 40000,
                porcentaje_lavadero: 40,
                monto_neto_lavadero: 16000,
                estado_pago_lavadero: 'pendiente',
                created_at: '2026-11-04T10:00:00Z',
                liquidado_at: null,
              },
              {
                id: 'liq-2',
                servicio_id: 'svc-2',
                monto_total: 30000,
                porcentaje_lavadero: 40,
                monto_neto_lavadero: 12000,
                estado_pago_lavadero: 'liquidado',
                created_at: '2026-11-03T10:00:00Z',
                liquidado_at: '2026-11-04T08:00:00Z',
              },
            ],
            error: null,
          }),
        } as any;
      }
      return {} as any;
    }) as any);

    const res = await useCase.execute('usr-lav-1');
    expect(res.saldoPendiente).toBe(16000);
    expect(res.saldoLiquidado).toBe(12000);
    expect(res.totalGanado).toBe(28000);
    expect(res.serviciosCompletados).toBe(2);
    expect(res.liquidaciones).toHaveLength(2);
    expect(res.liquidaciones[0].servicioId).toBe('svc-1');
    expect(res.liquidaciones[0].estadoPagoLavadero).toBe('pendiente');
    expect(res.liquidaciones[1].estadoPagoLavadero).toBe('liquidado');
  });
});

