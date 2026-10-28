import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CrearServicioConPagoUseCase, SolicitudNuevoServicioConPago } from './crear-servicio-con-pago.use-case.js';
import { CrearServicioUseCase } from './crear-servicio.use-case.js';
import { PagosRepositorio } from '../../pagos/domain/pago.js';
import { MegapagosClient } from '../../pagos/infrastructure/megapagos.client.js';

describe('CrearServicioConPagoUseCase', () => {
  let useCase: CrearServicioConPagoUseCase;
  let mockConfig: ConfigService;
  let mockCrearServicioUseCase: CrearServicioUseCase;
  let mockPagosRepositorio: PagosRepositorio;
  let mockMegapagosClient: MegapagosClient;

  const mockServicioCreado = {
    id: 'svc-uuid-1234',
    estado: 'solicitado',
    estadoPago: 'pendiente' as const,
    tipoLavado: { id: 'tipo-1', nombre: 'Lavado General' },
    precio: 45000,
    vehiculoId: 'veh-1',
    direccion: 'Calle 100 #15-20',
    latitud: 4.6097,
    longitud: -74.0817,
    fechaHoraRecogida: '2026-10-28T14:00:00Z',
    indicacionesAcceso: null,
    creadoAt: '2026-10-28T10:00:00Z',
  };

  beforeEach(() => {
    mockConfig = {
      getOrThrow: vi.fn((key: string) => {
        if (key === 'SUPABASE_URL') return 'https://test.supabase.co';
        if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'test-key';
        return '';
      }),
    } as unknown as ConfigService;

    mockCrearServicioUseCase = {
      execute: vi.fn().mockResolvedValue({
        servicio: mockServicioCreado,
        creado: true,
      }),
    } as unknown as CrearServicioUseCase;

    mockPagosRepositorio = {
      buscarPorServicioId: vi.fn().mockResolvedValue(null),
      crear: vi.fn().mockResolvedValue({
        id: 'pago-uuid-1',
        servicioId: 'svc-uuid-1234',
        monto: 45000,
        estado: 'pendiente',
        metodoPago: 'pse',
      }),
      actualizarEstado: vi.fn().mockResolvedValue(undefined),
      actualizarEstadoServicioYPago: vi.fn().mockResolvedValue(undefined),
    } as unknown as PagosRepositorio;

    mockMegapagosClient = {
      crearTransaccionPSE: vi.fn().mockResolvedValue({
        pseURL: 'https://registro.pse.com.co/pago',
        transactionId: 'TX-PSE-100',
        trazabilityCode: 'TRZ-01',
      }),
      crearTransaccionBreb: vi.fn().mockResolvedValue({
        key: 'KEY-BREB-200',
        base64Qr: 'data:image/png;base64,qr_mock',
        expirationDate: '2026-10-28T10:15:00Z',
        transactionId: 'TX-BREB-200',
      }),
    } as unknown as MegapagosClient;

    useCase = new CrearServicioConPagoUseCase(
      mockConfig,
      mockCrearServicioUseCase,
      mockPagosRepositorio,
      mockMegapagosClient,
    );

    // Mock para queries internas de supabase admin (clientes y auth)
    (useCase as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({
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
      }),
      auth: {
        admin: {
          getUserById: vi.fn().mockResolvedValue({
            data: { user: { email: 'natalia@gmail.com' } },
          }),
        },
      },
    };
  });

  it('crea el servicio con pago PSE y retorna la URL de redirección y el transactionId', async () => {
    const solicitud: SolicitudNuevoServicioConPago = {
      id: 'svc-uuid-1234',
      tipoLavadoId: 'tipo-1',
      vehiculoId: 'veh-1',
      direccion: 'Calle 100 #15-20',
      latitud: 4.6097,
      longitud: -74.0817,
      fechaHoraRecogida: '2026-10-28T14:00:00Z',
      metodoPago: 'pse',
      bancoCodigo: '1007',
    };

    const res = await useCase.execute('user-uuid-1', solicitud);

    expect(res.creado).toBe(true);
    expect(res.servicio.id).toBe('svc-uuid-1234');
    expect(res.pago.metodo).toBe('pse');
    expect(res.pago.pseURL).toBe('https://registro.pse.com.co/pago');
    expect(res.pago.transactionId).toBe('TX-PSE-100');
    expect(mockMegapagosClient.crearTransaccionPSE).toHaveBeenCalledWith(
      expect.objectContaining({
        bancoCodigo: '1007',
        monto: 45000,
        numeroDocumento: '1053800000',
      }),
    );
    expect(mockPagosRepositorio.crear).toHaveBeenCalledWith(
      expect.objectContaining({
        servicioId: 'svc-uuid-1234',
        monto: 45000,
        metodoPago: 'pse',
        transaccionId: 'TX-PSE-100',
      }),
    );
  });

  it('crea el servicio con pago Bre-B y retorna la llave dinámica y código QR', async () => {
    const solicitud: SolicitudNuevoServicioConPago = {
      id: 'svc-uuid-1234',
      tipoLavadoId: 'tipo-1',
      vehiculoId: 'veh-1',
      direccion: 'Calle 100 #15-20',
      latitud: 4.6097,
      longitud: -74.0817,
      fechaHoraRecogida: '2026-10-28T14:00:00Z',
      metodoPago: 'breb',
    };

    const res = await useCase.execute('user-uuid-1', solicitud);

    expect(res.creado).toBe(true);
    expect(res.pago.metodo).toBe('breb');
    expect(res.pago.key).toBe('KEY-BREB-200');
    expect(res.pago.base64Qr).toBe('data:image/png;base64,qr_mock');
    expect(res.pago.transactionId).toBe('TX-BREB-200');
    expect(mockMegapagosClient.crearTransaccionBreb).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: 'svc-uuid-1234',
        monto: 45000,
      }),
    );
  });

  it('rechaza solicitudes con método no válido o PSE sin banco', async () => {
    await expect(
      useCase.execute('user-1', {
        id: 'svc-1',
        tipoLavadoId: 't-1',
        vehiculoId: 'v-1',
        direccion: 'Calle 10',
        latitud: 4,
        longitud: -74,
        fechaHoraRecogida: '2026-10-28T14:00:00Z',
        metodoPago: 'otro' as unknown as 'pse',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      useCase.execute('user-1', {
        id: 'svc-1',
        tipoLavadoId: 't-1',
        vehiculoId: 'v-1',
        direccion: 'Calle 10',
        latitud: 4,
        longitud: -74,
        fechaHoraRecogida: '2026-10-28T14:00:00Z',
        metodoPago: 'pse',
        // bancoCodigo ausente
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
