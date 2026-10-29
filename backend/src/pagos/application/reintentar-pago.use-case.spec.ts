import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ReintentarPagoUseCase } from './reintentar-pago.use-case.js';
import { PagosRepositorio } from '../domain/pago.js';
import { MegapagosClient } from '../infrastructure/megapagos.client.js';

describe('ReintentarPagoUseCase', () => {
  let useCase: ReintentarPagoUseCase;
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
      crear: vi.fn().mockResolvedValue({ id: 'pago-1' } as any),
      buscarPorTransaccionId: vi.fn(),
      actualizarEstado: vi.fn(),
    } as unknown as PagosRepositorio;

    mockMegapagosClient = {
      crearTransaccionPSE: vi.fn().mockResolvedValue({
        pseURL: 'https://registro.pse.com.co/test',
        transactionId: 'TX-PSE-RETRY',
      }),
      crearTransaccionBreb: vi.fn().mockResolvedValue({
        key: 'BREB-KEY',
        base64Qr: 'base64-qr',
        expirationDate: '2026-10-29T12:00:00Z',
        transactionId: 'TX-BREB-RETRY',
      }),
    } as unknown as MegapagosClient;

    useCase = new ReintentarPagoUseCase(
      mockConfig,
      mockPagosRepositorio,
      mockMegapagosClient,
    );
  });

  it('lanza BadRequestException si el método de pago no es pse ni breb', async () => {
    await expect(
      useCase.execute('user-1', 'svc-1', { metodoPago: 'tarjeta' as any }),
    ).rejects.toThrow(BadRequestException);
  });

  it('lanza BadRequestException si el método es pse pero falta bancoCodigo', async () => {
    await expect(
      useCase.execute('user-1', 'svc-1', { metodoPago: 'pse' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('lanza NotFoundException si el servicio no existe', async () => {
    (useCase as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        }),
      }),
    };

    await expect(
      useCase.execute('user-1', 'svc-1', { metodoPago: 'pse', bancoCodigo: '1007' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('lanza ForbiddenException si el servicio pertenece a otro usuario', async () => {
    (useCase as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'svc-1',
                precio: 50000,
                estado_pago: 'pendiente',
                clientes: { user_id: 'otro-usuario' },
              },
              error: null,
            }),
          }),
        }),
      }),
    };

    await expect(
      useCase.execute('user-1', 'svc-1', { metodoPago: 'pse', bancoCodigo: '1007' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('lanza ConflictException si el servicio ya se encuentra pagado', async () => {
    (useCase as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'svc-1',
                precio: 50000,
                estado_pago: 'pagado',
                clientes: { user_id: 'user-1' },
              },
              error: null,
            }),
          }),
        }),
      }),
    };

    await expect(
      useCase.execute('user-1', 'svc-1', { metodoPago: 'pse', bancoCodigo: '1007' }),
    ).rejects.toThrow(ConflictException);
  });

  it('inicia reintento PSE exitosamente y actualiza pago y servicio', async () => {
    (useCase as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'servicios') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'svc-1',
                    precio: 50000,
                    estado: 'solicitado',
                    estado_pago: 'pendiente',
                    direccion_recogida: 'Calle 10 # 20-30',
                    tipos_lavado: { nombre: 'Lavado Premium' },
                    clientes: { user_id: 'user-1' },
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'clientes') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    nombre: 'Natalia',
                    apellido: 'Ceballos',
                    cedula: '1053800000',
                    telefono: '3001234567',
                  },
                }),
              }),
            }),
          };
        }
        return {};
      }),
      auth: {
        admin: {
          getUserById: vi.fn().mockResolvedValue({ data: { user: { email: 'nat@test.com' } } }),
        },
      },
    };

    (mockPagosRepositorio.buscarPorServicioId as any).mockResolvedValueOnce({
      id: 'pago-1',
      estado: 'pendiente',
    });

    const res = await useCase.execute('user-1', 'svc-1', {
      metodoPago: 'pse',
      bancoCodigo: '1007',
    });

    expect(res.pseURL).toBe('https://registro.pse.com.co/test');
    expect(res.transactionId).toBe('TX-PSE-RETRY');
    expect(mockMegapagosClient.crearTransaccionPSE).toHaveBeenCalledWith(
      expect.objectContaining({
        bancoCodigo: '1007',
        monto: 50000,
      }),
    );
    expect(mockPagosRepositorio.actualizarEstadoServicioYPago).toHaveBeenCalledWith(
      'svc-1',
      'pendiente',
      'TX-PSE-RETRY',
      expect.any(Object),
    );
  });

  it('lanza ConflictException si el servicio se encuentra cancelado', async () => {
    (useCase as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'svc-1',
                precio: 50000,
                estado: 'cancelado',
                estado_pago: 'pendiente',
                clientes: [{ user_id: 'user-1' }],
              },
              error: null,
            }),
          }),
        }),
      }),
    };

    await expect(
      useCase.execute('user-1', 'svc-1', { metodoPago: 'pse', bancoCodigo: '1007' }),
    ).rejects.toThrow(ConflictException);
  });

  it('soporta relación clientes como array y valida correctamente', async () => {
    (useCase as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'svc-1',
                precio: 50000,
                estado: 'solicitado',
                estado_pago: 'pendiente',
                clientes: [{ user_id: 'otro-usuario' }],
              },
              error: null,
            }),
          }),
        }),
      }),
    };

    await expect(
      useCase.execute('user-1', 'svc-1', { metodoPago: 'pse', bancoCodigo: '1007' }),
    ).rejects.toThrow(ForbiddenException);
  });
});
