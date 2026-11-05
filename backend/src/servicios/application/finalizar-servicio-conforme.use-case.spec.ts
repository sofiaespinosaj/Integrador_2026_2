import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NotFoundException, ConflictException, InternalServerErrorException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { FinalizarServicioConformeUseCase } from './finalizar-servicio-conforme.use-case.js';
import type { CambiarEstadoServicioUseCase } from './cambiar-estado-servicio.use-case.js';

describe('FinalizarServicioConformeUseCase (HU22)', () => {
  let useCase: FinalizarServicioConformeUseCase;
  let mockConfig: ConfigService;
  let mockCambiarEstado: CambiarEstadoServicioUseCase;
  let mockSupabaseAdmin: any;

  beforeEach(() => {
    mockConfig = {
      getOrThrow: vi.fn((key: string) => {
        if (key === 'SUPABASE_URL') return 'https://test.supabase.co';
        if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'test-key';
        return '';
      }),
    } as unknown as ConfigService;

    mockCambiarEstado = {
      execute: vi.fn().mockResolvedValue({ cambiado: true }),
    } as unknown as CambiarEstadoServicioUseCase;

    useCase = new FinalizarServicioConformeUseCase(mockConfig, mockCambiarEstado);

    // Mock supabase admin client
    mockSupabaseAdmin = (useCase as any).admin;
  });

  it('lanza NotFoundException si el servicio no existe', async () => {
    vi.spyOn(mockSupabaseAdmin, 'from').mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    });

    await expect(
      useCase.execute({
        servicioId: 'svc-no-existe',
        conductorUserId: 'usr-cond-1',
        coordenadas: { latitud: 5.068, longitud: -75.517 },
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('lanza ConflictException si el conductor no es el asignado', async () => {
    vi.spyOn(mockSupabaseAdmin, 'from').mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: {
          id: 'svc-1',
          estado: 'en_camino_regreso',
          conductores: { user_id: 'otro-conductor' },
        },
        error: null,
      }),
    });

    await expect(
      useCase.execute({
        servicioId: 'svc-1',
        conductorUserId: 'usr-cond-1',
        coordenadas: { latitud: 5.068, longitud: -75.517 },
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('lanza ConflictException (fail-closed) si el servicio no tiene conductor asignado', async () => {
    vi.spyOn(mockSupabaseAdmin, 'from').mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: {
          id: 'svc-1',
          estado: 'en_camino_regreso',
          conductores: null,
        },
        error: null,
      }),
    });

    await expect(
      useCase.execute({
        servicioId: 'svc-1',
        conductorUserId: 'usr-cond-1',
        coordenadas: { latitud: 5.068, longitud: -75.517 },
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('lanza ConflictException si el servicio no tiene conductor_id o lavadero_id para liquidar', async () => {
    vi.spyOn(mockSupabaseAdmin, 'from').mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: {
          id: 'svc-1',
          estado: 'en_camino_regreso',
          conductores: { user_id: 'usr-cond-1' },
          conductor_id: null,
          lavadero_id: 'lav-1',
        },
        error: null,
      }),
    });

    await expect(
      useCase.execute({
        servicioId: 'svc-1',
        conductorUserId: 'usr-cond-1',
        coordenadas: { latitud: 5.068, longitud: -75.517 },
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('finaliza el servicio, ejecuta transiciones y liquida con porcentajes tentativos (35%, 40%, 25%)', async () => {
    const servicioMock = {
      id: 'svc-1',
      estado: 'en_camino_regreso',
      estado_pago: 'pagado',
      precio: 32000,
      conductor_id: 'cond-uuid',
      lavadero_id: 'lav-uuid',
      conductores: { user_id: 'usr-cond-1' },
    };

    const upsertSpy = vi.fn().mockResolvedValue({ error: null });
    const updateSpy = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: null }),
    });

    vi.spyOn(mockSupabaseAdmin, 'from').mockImplementation(((table: any) => {
      if (table === 'servicios') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: servicioMock, error: null }),
          update: updateSpy,
        } as any;
      }
      if (table === 'liquidaciones_servicio') {
        return {
          upsert: upsertSpy,
        } as any;
      }
      return {} as any;
    }) as any);

    const resultado = await useCase.execute({
      servicioId: 'svc-1',
      conductorUserId: 'usr-cond-1',
      coordenadas: { latitud: 5.0689, longitud: -75.5173 },
    });

    // 1. Verificó transiciones de estado
    expect(mockCambiarEstado.execute).toHaveBeenCalledWith({
      servicioId: 'svc-1',
      estadoEsperado: 'en_camino_regreso',
      estadoDestino: 'vehiculo_entregado',
      rol: 'conductor',
      actorId: 'usr-cond-1',
    });

    expect(mockCambiarEstado.execute).toHaveBeenCalledWith({
      servicioId: 'svc-1',
      estadoEsperado: 'vehiculo_entregado',
      estadoDestino: 'servicio_finalizado',
      rol: 'sistema',
      actorId: null,
    });

    // 2. Registró auditoría de entrega
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        latitud_entrega_real: 5.0689,
        longitud_entrega_real: -75.5173,
      }),
    );

    // 3. Acreditó la liquidación en la base de datos
    expect(upsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        servicio_id: 'svc-1',
        monto_total: 32000,
        monto_comision_admin: 11200, // 35%
        monto_neto_lavadero: 12800,  // 40%
        monto_neto_conductor: 8000,  // 25%
        estado_pago_lavadero: 'pendiente',
        estado_pago_conductor: 'pendiente',
      }),
      { onConflict: 'servicio_id' },
    );

    expect(resultado.finalizado).toBe(true);
    expect(resultado.estado).toBe('servicio_finalizado');
    expect(resultado.liquidacion.comisionAdmin).toBe(11200);
    expect(resultado.liquidacion.montoLavadero).toBe(12800);
    expect(resultado.liquidacion.montoConductor).toBe(8000);
  });
  it('lanza ConflictException si el servicio no tiene pago confirmado (estado_pago !== pagado)', async () => {
    vi.spyOn(mockSupabaseAdmin, 'from').mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: {
          id: 'svc-1',
          estado: 'en_camino_regreso',
          estado_pago: 'pendiente',
          conductor_id: 'cond-1',
          lavadero_id: 'lav-1',
          conductores: { user_id: 'usr-cond-1' },
        },
        error: null,
      }),
    });

    await expect(
      useCase.execute({
        servicioId: 'svc-1',
        conductorUserId: 'usr-cond-1',
        coordenadas: { latitud: 5.068, longitud: -75.517 },
      }),
    ).rejects.toThrow(new ConflictException('No se puede finalizar un servicio sin pago confirmado'));
  });

  it('en reintento con estado servicio_finalizado pero sin liquidación en BD, repara la inconsistencia y persiste la liquidación', async () => {
    const servicioMock = {
      id: 'svc-1',
      estado: 'servicio_finalizado',
      estado_pago: 'pagado',
      precio: 32000,
      conductor_id: 'cond-uuid',
      lavadero_id: 'lav-uuid',
      conductores: { user_id: 'usr-cond-1' },
    };

    const upsertSpy = vi.fn().mockResolvedValue({ error: null });

    vi.spyOn(mockSupabaseAdmin, 'from').mockImplementation(((table: any) => {
      if (table === 'servicios') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: servicioMock, error: null }),
        } as any;
      }
      if (table === 'liquidaciones_servicio') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          upsert: upsertSpy,
        } as any;
      }
      return {} as any;
    }) as any);

    const resultado = await useCase.execute({
      servicioId: 'svc-1',
      conductorUserId: 'usr-cond-1',
      coordenadas: { latitud: 5.0689, longitud: -75.5173 },
    });

    expect(resultado.finalizado).toBe(true);
    expect(resultado.estado).toBe('servicio_finalizado');
    expect(upsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        servicio_id: 'svc-1',
        monto_total: 32000,
        monto_neto_conductor: 8000,
        monto_neto_lavadero: 12800,
      }),
      { onConflict: 'servicio_id', ignoreDuplicates: true },
    );
  });

  it('lanza InternalServerErrorException si la actualización de auditoría de entrega falla', async () => {
    const servicioMock = {
      id: 'svc-1',
      estado: 'en_camino_regreso',
      estado_pago: 'pagado',
      precio: 32000,
      conductor_id: 'cond-uuid',
      lavadero_id: 'lav-uuid',
      conductores: { user_id: 'usr-cond-1' },
    };

    vi.spyOn(mockSupabaseAdmin, 'from').mockImplementation(((table: any) => {
      if (table === 'servicios') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: servicioMock, error: null }),
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: { message: 'DB connection timeout' } }),
          }),
        } as any;
      }
      return {} as any;
    }) as any);

    await expect(
      useCase.execute({
        servicioId: 'svc-1',
        conductorUserId: 'usr-cond-1',
        coordenadas: { latitud: 5.0689, longitud: -75.5173 },
      }),
    ).rejects.toThrow(new InternalServerErrorException('Error al registrar la auditoría de entrega'));
  });
  it('lanza ConflictException si el servicio no está en un estado apto para entrega (ej. en_lavadero)', async () => {
    const servicioMock = {
      id: 'svc-1',
      estado: 'en_lavadero',
      estado_pago: 'pagado',
      precio: 32000,
      conductor_id: 'cond-uuid',
      lavadero_id: 'lav-uuid',
      conductores: { user_id: 'usr-cond-1' },
    };

    vi.spyOn(mockSupabaseAdmin, 'from').mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: servicioMock, error: null }),
    });

    await expect(
      useCase.execute({
        servicioId: 'svc-1',
        conductorUserId: 'usr-cond-1',
        coordenadas: { latitud: 5.0689, longitud: -75.5173 },
      }),
    ).rejects.toThrow(ConflictException);
  });
});