import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { VerificarPagoUseCase } from './verificar-pago.use-case.js';
import { PagosRepositorio } from '../domain/pago.js';
import { MegapagosClient } from '../infrastructure/megapagos.client.js';

describe('VerificarPagoUseCase', () => {
  let useCase: VerificarPagoUseCase;
  let mockConfig: ConfigService;
  let mockPagosRepositorio: PagosRepositorio;
  let mockMegapagosClient: MegapagosClient;

  beforeEach(() => {
    mockConfig = {
      getOrThrow: vi.fn((key: string) => {
        if (key === 'SUPABASE_URL') return 'https://test.supabase.co';
        if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'test-key';
        return '';
      }),
    } as unknown as ConfigService;

    mockPagosRepositorio = {
      buscarPorServicioId: vi.fn(),
      actualizarEstadoServicioYPago: vi.fn().mockResolvedValue(undefined),
      crear: vi.fn(),
      buscarPorTransaccionId: vi.fn(),
      actualizarEstado: vi.fn(),
    } as unknown as PagosRepositorio;

    mockMegapagosClient = {
      consultarEstadoTransaccion: vi.fn(),
    } as unknown as MegapagosClient;

    useCase = new VerificarPagoUseCase(
      mockConfig,
      mockPagosRepositorio,
      mockMegapagosClient,
    );
  });

  it('retorna estado pagado directamente si el pago ya estaba aprobado en base de datos', async () => {
    (useCase as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'svc-1',
                cliente_id: 'cli-1',
                precio: 50000,
                estado_pago: 'pagado',
                clientes: { user_id: 'user-1' },
              },
            }),
          }),
        }),
      }),
    };

    vi.mocked(mockPagosRepositorio.buscarPorServicioId).mockResolvedValue({
      id: 'pago-1',
      servicioId: 'svc-1',
      concepto: 'servicio',
      monto: 50000,
      estado: 'pagado',
      pasarela: 'megapagos',
      metodoPago: 'pse',
      referenciaPasarela: 'REF-1',
      transaccionId: 'TX-1',
      payloadRespuesta: null,
      createdAt: '2026-10-28T10:00:00Z',
      updatedAt: '2026-10-28T10:05:00Z',
    });

    const res = await useCase.execute('user-1', 'svc-1');

    expect(res.estadoPago).toBe('pagado');
    expect(mockMegapagosClient.consultarEstadoTransaccion).not.toHaveBeenCalled();
  });

  it('sincroniza con Megapagos si está pendiente y actualiza a pagado cuando la pasarela confirma aprobación', async () => {
    (useCase as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'svc-2',
                cliente_id: 'cli-1',
                precio: 50000,
                estado_pago: 'pendiente',
                clientes: { user_id: 'user-1' },
              },
            }),
          }),
        }),
      }),
    };

    vi.mocked(mockPagosRepositorio.buscarPorServicioId).mockResolvedValue({
      id: 'pago-2',
      servicioId: 'svc-2',
      concepto: 'servicio',
      monto: 50000,
      estado: 'pendiente',
      pasarela: 'megapagos',
      metodoPago: 'pse',
      referenciaPasarela: 'REF-2',
      transaccionId: 'TX-2',
      payloadRespuesta: null,
      createdAt: '2026-10-28T10:00:00Z',
      updatedAt: '2026-10-28T10:00:00Z',
    });

    vi.mocked(mockMegapagosClient.consultarEstadoTransaccion).mockResolvedValue({
      estado: 'pagado',
      codigoMegapagos: 1,
    });

    const res = await useCase.execute('user-1', 'svc-2');

    expect(res.estadoPago).toBe('pagado');
    expect(mockPagosRepositorio.actualizarEstadoServicioYPago).toHaveBeenCalledWith(
      'svc-2',
      'pagado',
      'TX-2',
      expect.anything(),
    );
  });

  it('rechaza con ForbiddenException si el servicio pertenece a otro cliente', async () => {
    (useCase as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'svc-ajeno',
                cliente_id: 'cli-otro',
                precio: 50000,
                estado_pago: 'pendiente',
                clientes: { user_id: 'user-otro' },
              },
            }),
          }),
        }),
      }),
    };

    await expect(useCase.execute('user-intruso', 'svc-ajeno')).rejects.toThrow(ForbiddenException);
  });

  it('rechaza con ForbiddenException si la relación clientes es un array y no coincide', async () => {
    (useCase as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'svc-ajeno',
                cliente_id: 'cli-otro',
                precio: 50000,
                estado_pago: 'pendiente',
                clientes: [{ user_id: 'user-otro' }],
              },
            }),
          }),
        }),
      }),
    };

    await expect(useCase.execute('user-intruso', 'svc-ajeno')).rejects.toThrow(ForbiddenException);
  });
});
