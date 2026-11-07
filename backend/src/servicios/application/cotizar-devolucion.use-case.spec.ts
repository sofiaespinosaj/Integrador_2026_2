import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CotizarDevolucionUseCase } from './cotizar-devolucion.use-case.js';
import type { ConfigService } from '@nestjs/config';
import type { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import type { Reloj } from '../domain/reloj.js';

describe('CotizarDevolucionUseCase (HU42)', () => {
  let useCase: CotizarDevolucionUseCase;
  let mockServiciosRepo: ServiciosRepositorio;
  let mockConfig: ConfigService;
  let mockReloj: Reloj;
  let mockAdminClient: any;

  beforeEach(() => {
    mockServiciosRepo = {
      buscarClientePorUsuario: vi.fn(),
      buscarDetalle: vi.fn(),
    } as any;

    mockConfig = {
      getOrThrow: vi.fn((key: string) => {
        if (key === 'SUPABASE_URL') return 'https://test.supabase.co';
        if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'test-key';
        return '';
      }),
    } as any;

    mockReloj = {
      ahora: vi.fn(() => '2026-11-06T10:00:00.000Z'),
    } as any;

    useCase = new CotizarDevolucionUseCase(mockConfig, mockServiciosRepo, mockReloj);

    // Mockeamos la instancia privada del cliente admin de supabase
    mockAdminClient = {
      from: vi.fn(),
      auth: {
        admin: {
          getUserById: vi.fn().mockResolvedValue({
            data: { user: { email: 'carlos@test.com' } },
          }),
        },
      },
    };
    (useCase as any).admin = mockAdminClient;
  });

  it('lanza ForbiddenException si el usuario no tiene perfil de cliente', async () => {
    vi.mocked(mockServiciosRepo.buscarClientePorUsuario).mockResolvedValue(null);

    await expect(useCase.execute('user-sin-perfil', 'svc-123')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('lanza NotFoundException si el servicio no existe o es ajeno', async () => {
    vi.mocked(mockServiciosRepo.buscarClientePorUsuario).mockResolvedValue({
      id: 'cliente-1',
      usuarioId: 'user-1',
    } as any);

    mockAdminClient.from.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      }),
    });

    await expect(useCase.execute('user-1', 'svc-inexistente')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('lanza ConflictException fail-closed si el servicio no ha sido pagado', async () => {
    vi.mocked(mockServiciosRepo.buscarClientePorUsuario).mockResolvedValue({
      id: 'cliente-1',
      usuarioId: 'user-1',
    } as any);

    mockAdminClient.from.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({
            data: {
              id: 'svc-1',
              cliente_id: 'cliente-1',
              estado: 'solicitado',
              estado_pago: 'pendiente',
              precio: 50000,
              fecha_hora_recogida: '2026-11-06T15:00:00.000Z',
            },
            error: null,
          }),
        }),
      }),
    });

    await expect(useCase.execute('user-1', 'svc-1')).rejects.toThrow(
      ConflictException,
    );
  });

  it('calcula devolución al 100% para cancelación anticipada (> 2 horas antes)', async () => {
    vi.mocked(mockServiciosRepo.buscarClientePorUsuario).mockResolvedValue({
      id: 'cliente-1',
      usuarioId: 'user-1',
    } as any);

    // Recogida a las 14:00 (4 horas después de las 10:00 -> 240 minutos)
    const mockServicio = {
      id: 'svc-1',
      cliente_id: 'cliente-1',
      estado: 'conductor_asignado',
      estado_pago: 'pagado',
      precio: 60000,
      fecha_hora_recogida: '2026-11-06T14:00:00.000Z',
    };

    mockAdminClient.from.mockImplementation((tabla: string) => {
      if (tabla === 'servicios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: mockServicio, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'parametros_cancelacion') {
        return {
          select: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { umbral_minutos: 120, porcentaje_penalizacion_tardia: 15.0 },
              error: null,
            }),
          }),
        };
      }
      if (tabla === 'clientes') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  nombre: 'Carlos',
                  apellido: 'Gomez',
                  cedula: '11223344',
                  tipo_documento: 'CC',
                  correo: 'carlos@test.com',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (tabla === 'datos_bancarios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  banco: 'Bancolombia',
                  tipo_cuenta: 'Ahorros',
                  numero_cuenta_mascara: '****3344',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      return {};
    });

    const cotizacion = await useCase.execute('user-1', 'svc-1');

    expect(cotizacion.montoPagado).toBe(60000);
    expect(cotizacion.esCancelacionTardia).toBe(false);
    expect(cotizacion.porcentajePenalizacion).toBe(0);
    expect(cotizacion.montoPenalizacion).toBe(0);
    expect(cotizacion.montoADevolver).toBe(60000);
    expect(cotizacion.minutosRestantes).toBe(240);
    expect(cotizacion.datosPrecargados.titularNombre).toBe('Carlos Gomez');
    expect(cotizacion.datosPrecargados.numeroDocumento).toBe('11223344');
    expect(cotizacion.datosPrecargados.tieneCuentaPrevia).toBe(true);
    expect(cotizacion.datosPrecargados.banco).toBe('Bancolombia');
    expect(cotizacion.datosPrecargados.numeroCuentaMascara).toBe('****3344');
  });

  it('calcula penalización dinámica de BD para cancelación tardía (<= 2 horas antes)', async () => {
    vi.mocked(mockServiciosRepo.buscarClientePorUsuario).mockResolvedValue({
      id: 'cliente-1',
      usuarioId: 'user-1',
    } as any);

    // Recogida a las 11:30 (1 hora y media después de las 10:00 -> 90 minutos)
    const mockServicio = {
      id: 'svc-1',
      cliente_id: 'cliente-1',
      estado: 'en_camino_recogida',
      estado_pago: 'pagado',
      precio: 80000,
      fecha_hora_recogida: '2026-11-06T11:30:00.000Z',
    };

    mockAdminClient.from.mockImplementation((tabla: string) => {
      if (tabla === 'servicios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: mockServicio, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'parametros_cancelacion') {
        // Supongamos que la administración cambió el porcentaje al 20%
        return {
          select: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { umbral_minutos: 120, porcentaje_penalizacion_tardia: 20.0 },
              error: null,
            }),
          }),
        };
      }
      if (tabla === 'clientes') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  nombre: 'Carlos',
                  apellido: 'Gomez',
                  cedula: '11223344',
                  tipo_documento: 'CC',
                  correo: 'carlos@test.com',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (tabla === 'datos_bancarios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        };
      }
      return {};
    });

    const cotizacion = await useCase.execute('user-1', 'svc-1');

    expect(cotizacion.montoPagado).toBe(80000);
    expect(cotizacion.esCancelacionTardia).toBe(true);
    expect(cotizacion.porcentajePenalizacion).toBe(20.0);
    // 20% de 80.000 = 16.000
    expect(cotizacion.montoPenalizacion).toBe(16000);
    // 80.000 - 16.000 = 64.000
    expect(cotizacion.montoADevolver).toBe(64000);
    expect(cotizacion.minutosRestantes).toBe(90);
  });

  it('permite cotizar si el servicio ya fue marcado como reembolsado', async () => {
    vi.mocked(mockServiciosRepo.buscarClientePorUsuario).mockResolvedValue({
      id: 'cliente-1',
      usuarioId: 'user-1',
    } as any);

    const mockServicio = {
      id: 'svc-1',
      cliente_id: 'cliente-1',
      estado: 'cancelado',
      estado_pago: 'reembolsado',
      precio: 50000,
      fecha_hora_recogida: '2026-11-06T15:00:00.000Z',
    };

    mockAdminClient.from.mockImplementation((tabla: string) => {
      if (tabla === 'servicios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: mockServicio, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'parametros_cancelacion') {
        return {
          select: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { umbral_minutos: 120, porcentaje_penalizacion_tardia: 15 },
              error: null,
            }),
          }),
        };
      }
      if (tabla === 'clientes') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'datos_bancarios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        };
      }
      return {};
    });

    const cotizacion = await useCase.execute('user-1', 'svc-1');
    expect(cotizacion.montoPagado).toBe(50000);
  });
});
