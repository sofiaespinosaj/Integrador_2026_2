import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RadicarDevolucionUseCase } from './radicar-devolucion.use-case.js';
import type { ConfigService } from '@nestjs/config';
import type { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import type { CancelacionRepositorio } from './cancelacion.repositorio.js';
import type { CotizarDevolucionUseCase } from './cotizar-devolucion.use-case.js';
import type { CryptoBancarioService } from '../../datos-bancarios/application/crypto-bancario.service.js';
import type { NotificadorDevolucionAdminService } from './notificador-devolucion-admin.service.js';
import { MSG_DEVOLUCION_RADICADA } from '../domain/devolucion.js';

describe('RadicarDevolucionUseCase (HU42)', () => {
  let useCase: RadicarDevolucionUseCase;
  let mockServiciosRepo: ServiciosRepositorio;
  let mockCancelacionRepo: CancelacionRepositorio;
  let mockCotizarUseCase: CotizarDevolucionUseCase;
  let mockCryptoService: CryptoBancarioService;
  let mockNotificadorAdmin: NotificadorDevolucionAdminService;
  let mockConfig: ConfigService;
  let mockAdminClient: any;

  beforeEach(() => {
    mockServiciosRepo = {
      buscarClientePorUsuario: vi.fn(),
      buscarDetalle: vi.fn(),
    } as any;

    mockCancelacionRepo = {
      cancelar: vi.fn(),
      cotizar: vi.fn(),
    } as any;

    mockCotizarUseCase = {
      execute: vi.fn(),
    } as any;

    mockCryptoService = {
      encriptar: vi.fn((num: string) => `ENC_${num}`),
      enmascarar: vi.fn((num: string) => `****${num.slice(-4)}`),
      desencriptar: vi.fn(),
    } as any;

    mockNotificadorAdmin = {
      notificarDevolucionRadicada: vi.fn().mockResolvedValue(undefined),
    } as any;

    mockConfig = {
      getOrThrow: vi.fn((key: string) => {
        if (key === 'SUPABASE_URL') return 'https://test.supabase.co';
        if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'test-key';
        return '';
      }),
    } as any;

    useCase = new RadicarDevolucionUseCase(
      mockConfig,
      mockServiciosRepo,
      mockCancelacionRepo,
      mockCotizarUseCase,
      mockCryptoService,
      mockNotificadorAdmin,
    );

    mockAdminClient = {
      from: vi.fn(),
      auth: {
        admin: {
          getUserById: vi.fn().mockResolvedValue({ data: { user: { email: 'cliente@test.com' } } }),
        },
      },
    };
    (useCase as any).admin = mockAdminClient;
  });

  it('lanza ForbiddenException si el usuario no tiene perfil de cliente', async () => {
    vi.mocked(mockServiciosRepo.buscarClientePorUsuario).mockResolvedValue(null);

    await expect(
      useCase.execute('user-1', 'svc-1', {
        banco: 'Bancolombia',
        tipo_cuenta: 'Ahorros',
        numero_cuenta: '1234567890',
        confirmacion_cuenta: '1234567890',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('lanza ConflictException fail-closed si el servicio no está pagado', async () => {
    vi.mocked(mockServiciosRepo.buscarClientePorUsuario).mockResolvedValue({
      id: 'cliente-1',
      usuarioId: 'user-1',
    } as any);

    mockAdminClient.from.mockImplementation((tabla: string) => {
      if (tabla === 'servicios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 'svc-1',
                  cliente_id: 'cliente-1',
                  estado: 'solicitado',
                  estado_pago: 'pendiente', // NO pagado
                  precio: 50000,
                },
                error: null,
              }),
            }),
          }),
        };
      }
      return {};
    });

    await expect(
      useCase.execute('user-1', 'svc-1', {
        banco: 'Bancolombia',
        tipo_cuenta: 'Ahorros',
        numero_cuenta: '1234567890',
        confirmacion_cuenta: '1234567890',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('idempotencia: si ya existe radicado para este servicio, retorna la existente sin duplicar', async () => {
    vi.mocked(mockServiciosRepo.buscarClientePorUsuario).mockResolvedValue({
      id: 'cliente-1',
      usuarioId: 'user-1',
    } as any);

    const devPrevia = {
      id: 'dev-99',
      radicado: 'DEV-20261106-00099',
      servicio_id: 'svc-1',
      cliente_id: 'cliente-1',
      monto_pagado: 50000,
      es_cancelacion_tardia: false,
      porcentaje_penalizacion: 0,
      monto_penalizacion: 0,
      monto_a_devolver: 50000,
      titular_nombre: 'Juan Perez',
      tipo_documento: 'CC',
      numero_documento: '12345678',
      banco: 'Bancolombia',
      tipo_cuenta: 'Ahorros',
      numero_cuenta_mascara: '****7890',
      correo_notificacion: 'cliente@test.com',
      estado: 'pendiente',
      created_at: '2026-11-06T10:00:00.000Z',
    };

    mockAdminClient.from.mockImplementation((tabla: string) => {
      if (tabla === 'servicios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 'svc-1',
                  cliente_id: 'cliente-1',
                  estado: 'cancelado',
                  estado_pago: 'pagado',
                  precio: 50000,
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (tabla === 'solicitudes_devolucion') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: devPrevia, error: null }),
            }),
          }),
        };
      }
      return {};
    });

    const res = await useCase.execute('user-1', 'svc-1', {
      banco: 'Bancolombia',
      tipo_cuenta: 'Ahorros',
      numero_cuenta: '1234567890',
      confirmacion_cuenta: '1234567890',
    });

    expect(res.radicado).toBe('DEV-20261106-00099');
    expect(res.aviso).toBe(MSG_DEVOLUCION_RADICADA);
    // Verificamos que NO se llamó al notificador nuevamente (idempotencia)
    expect(mockNotificadorAdmin.notificarDevolucionRadicada).not.toHaveBeenCalled();
  });

  it('lanza BadRequestException si los números de cuenta no coinciden', async () => {
    vi.mocked(mockServiciosRepo.buscarClientePorUsuario).mockResolvedValue({
      id: 'cliente-1',
      usuarioId: 'user-1',
    } as any);

    mockAdminClient.from.mockImplementation((tabla: string) => {
      if (tabla === 'servicios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 'svc-1',
                  cliente_id: 'cliente-1',
                  estado: 'conductor_asignado',
                  estado_pago: 'pagado',
                  precio: 50000,
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (tabla === 'solicitudes_devolucion') {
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

    await expect(
      useCase.execute('user-1', 'svc-1', {
        banco: 'Bancolombia',
        tipo_cuenta: 'Ahorros',
        numero_cuenta: '1234567890',
        confirmacion_cuenta: '9999999999', // Discrepancia
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('lanza BadRequestException si la cuenta Nequi no es celular de 10 dígitos iniciando en 3', async () => {
    vi.mocked(mockServiciosRepo.buscarClientePorUsuario).mockResolvedValue({
      id: 'cliente-1',
      usuarioId: 'user-1',
    } as any);

    mockAdminClient.from.mockImplementation((tabla: string) => {
      if (tabla === 'servicios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 'svc-1',
                  cliente_id: 'cliente-1',
                  estado: 'conductor_asignado',
                  estado_pago: 'pagado',
                  precio: 50000,
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (tabla === 'solicitudes_devolucion') {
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

    await expect(
      useCase.execute('user-1', 'svc-1', {
        banco: 'Nequi',
        tipo_cuenta: 'Deposito_Bajo_Monto',
        numero_cuenta: '1234567890', // No inicia en 3
        confirmacion_cuenta: '1234567890',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('radica exitosamente la solicitud de devolución, cifra la cuenta y notifica al administrador', async () => {
    vi.mocked(mockServiciosRepo.buscarClientePorUsuario).mockResolvedValue({
      id: 'cliente-1',
      usuarioId: 'user-1',
    } as any);

    vi.mocked(mockCotizarUseCase.execute).mockResolvedValue({
      servicioId: 'svc-1',
      montoPagado: 50000,
      esCancelacionTardia: true,
      porcentajePenalizacion: 15,
      montoPenalizacion: 7500,
      montoADevolver: 42500,
      minutosRestantes: 60,
      umbralMinutos: 120,
      politicaTexto: 'Penalización 15%',
      datosPrecargados: {
        titularNombre: 'Maria Rodriguez',
        tipoDocumento: 'CC',
        numeroDocumento: '55667788',
        correoNotificacion: 'maria@ejemplo.com',
        tieneCuentaPrevia: false,
      },
    });

    const mockNuevaDev = {
      id: 'dev-1',
      radicado: 'DEV-20261106-00001',
      servicio_id: 'svc-1',
      cliente_id: 'cliente-1',
      monto_pagado: 50000,
      es_cancelacion_tardia: true,
      porcentaje_penalizacion: 15,
      monto_penalizacion: 7500,
      monto_a_devolver: 42500,
      motivo_cancelacion: 'Imprevisto personal',
      titular_nombre: 'Maria Rodriguez',
      tipo_documento: 'CC',
      numero_documento: '55667788',
      banco: 'Nequi',
      tipo_cuenta: 'Deposito_Bajo_Monto',
      numero_cuenta_mascara: '****4567',
      correo_notificacion: 'cliente@test.com',
      estado: 'pendiente',
      created_at: '2026-11-06T10:05:00.000Z',
    };

    mockAdminClient.from.mockImplementation((tabla: string) => {
      if (tabla === 'servicios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 'svc-1',
                  cliente_id: 'cliente-1',
                  estado: 'conductor_asignado',
                  estado_pago: 'pagado',
                  precio: 50000,
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (tabla === 'solicitudes_devolucion') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
          insert: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({ data: mockNuevaDev, error: null }),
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
                  nombre: 'Maria',
                  apellido: 'Rodriguez',
                  cedula: '55667788',
                  tipo_documento: 'CC',
                  correo: 'maria@ejemplo.com',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (tabla === 'datos_bancarios') {
        return {
          upsert: vi.fn().mockResolvedValue({ error: null }),
        };
      }
      return {};
    });

    const res = await useCase.execute('user-1', 'svc-1', {
      banco: 'Nequi',
      tipo_cuenta: 'Deposito_Bajo_Monto',
      numero_cuenta: '3001234567',
      confirmacion_cuenta: '3001234567',
      motivo_cancelacion: 'Imprevisto personal',
    });

    expect(res.radicado).toBe('DEV-20261106-00001');
    expect(res.montoADevolver).toBe(42500);
    expect(res.montoPenalizacion).toBe(7500);
    expect(res.aviso).toBe(MSG_DEVOLUCION_RADICADA);
    // Verificamos que se cifró la cuenta
    expect(mockCryptoService.encriptar).toHaveBeenCalledWith('3001234567');
    // Verificamos que se envió el correo de notificación al administrador
    expect(mockNotificadorAdmin.notificarDevolucionRadicada).toHaveBeenCalledWith(
      expect.objectContaining({
        radicado: 'DEV-20261106-00001',
        servicioId: 'svc-1',
        clienteNombre: 'Maria Rodriguez',
        clienteCedula: '55667788',
        montoPagado: 50000,
        montoADevolver: 42500,
      }),
    );
  });

  it('H-01 (Seguridad): si la cancelación previa del servicio falla, aborta la radicación y propaga el error', async () => {
    vi.mocked(mockServiciosRepo.buscarClientePorUsuario).mockResolvedValue({
      id: 'cliente-1',
      usuarioId: 'user-1',
    } as any);

    mockAdminClient.from.mockImplementation((tabla: string) => {
      if (tabla === 'servicios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 'svc-1',
                  cliente_id: 'cliente-1',
                  estado: 'en_camino_recogida', // No cancelado
                  estado_pago: 'pagado',
                  precio: 50000,
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (tabla === 'solicitudes_devolucion') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        };
      }
      if (tabla === 'clientes') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { nombre: 'Maria', apellido: 'Rodriguez', cedula: '55667788' },
                error: null,
              }),
            }),
          }),
        };
      }
      return {};
    });

    vi.mocked(mockCotizarUseCase.execute).mockResolvedValue({
      servicioId: 'svc-1',
      montoPagado: 50000,
      esCancelacionTardia: false,
      porcentajePenalizacion: 0,
      montoPenalizacion: 0,
      montoADevolver: 50000,
      minutosRestantes: 180,
      umbralMinutos: 120,
      politicaTexto: '100%',
      datosPrecargados: {
        titularNombre: 'Maria Rodriguez',
        tipoDocumento: 'CC',
        numeroDocumento: '55667788',
        correoNotificacion: 'maria@ejemplo.com',
        tieneCuentaPrevia: false,
      },
    });

    // Simular que el repositorio de cancelación rechaza la operación porque el servicio ya avanzó
    vi.mocked(mockCancelacionRepo.cancelar).mockRejectedValueOnce(
      new ConflictException('El servicio no se encuentra en un estado cancelable.'),
    );

    await expect(
      useCase.execute('user-1', 'svc-1', {
        banco: 'Bancolombia',
        tipo_cuenta: 'Ahorros',
        numero_cuenta: '1234567890',
        confirmacion_cuenta: '1234567890',
      }),
    ).rejects.toThrow(ConflictException);

    // Asegurarse de que no se notificó al admin de ninguna devolución
    expect(mockNotificadorAdmin.notificarDevolucionRadicada).not.toHaveBeenCalled();
  });

  it('listarPorUsuario retorna lista de solicitudes de devolución del cliente', async () => {
    vi.mocked(mockServiciosRepo.buscarClientePorUsuario).mockResolvedValue({
      id: 'cliente-1',
      usuarioId: 'user-1',
    } as any);

    mockAdminClient.from.mockImplementation((tabla: string) => {
      if (tabla === 'solicitudes_devolucion') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 'dev-1',
                    radicado: 'DEV-20261106-00001',
                    servicio_id: 'svc-1',
                    cliente_id: 'cliente-1',
                    monto_pagado: 50000,
                    es_cancelacion_tardia: false,
                    porcentaje_penalizacion: 0,
                    monto_penalizacion: 0,
                    monto_a_devolver: 50000,
                    titular_nombre: 'Maria',
                    tipo_documento: 'CC',
                    numero_documento: '123',
                    banco: 'Bancolombia',
                    tipo_cuenta: 'Ahorros',
                    numero_cuenta_mascara: '****1234',
                    correo_notificacion: 'maria@test.com',
                    estado: 'pendiente',
                    created_at: '2026-11-06T10:00:00.000Z',
                  },
                ],
                error: null,
              }),
            }),
          }),
        };
      }
      return {};
    });

    const lista = await useCase.listarPorUsuario('user-1');
    expect(lista).toHaveLength(1);
    expect(lista[0].radicado).toBe('DEV-20261106-00001');
    expect(lista[0].montoADevolver).toBe(50000);
  });

  it('maneja condición de carrera (23505) en la inserción retornando el radicado ganador de la carrera', async () => {
    vi.mocked(mockServiciosRepo.buscarClientePorUsuario).mockResolvedValue({
      id: 'cliente-1',
      usuarioId: 'user-1',
    } as any);

    vi.mocked(mockCotizarUseCase.execute).mockResolvedValue({
      servicioId: 'svc-1',
      montoPagado: 50000,
      esCancelacionTardia: false,
      porcentajePenalizacion: 0,
      montoPenalizacion: 0,
      montoADevolver: 50000,
      minutosRestantes: 180,
      umbralMinutos: 120,
      datosBancariosPreexistentes: null,
      datosPrecargados: {
        titularNombre: 'DANIEL CEBALLOS',
        tipoDocumento: 'CC',
        numeroDocumento: '1053860037',
        correo: 'cliente@test.com',
      },
    } as any);

    const devGanadora = {
      id: 'dev-carrera',
      radicado: 'DEV-20261106-00099',
      servicio_id: 'svc-1',
      cliente_id: 'cliente-1',
      monto_pagado: 50000,
      es_cancelacion_tardia: false,
      porcentaje_penalizacion: 0,
      monto_penalizacion: 0,
      monto_a_devolver: 50000,
      titular_nombre: 'DANIEL CEBALLOS',
      tipo_documento: 'CC',
      numero_documento: '1053860037',
      banco: 'Bancolombia',
      tipo_cuenta: 'Ahorros',
      numero_cuenta_mascara: '****4384',
      correo_notificacion: 'cliente@test.com',
      estado: 'pendiente',
      created_at: '2026-11-06T10:00:00.000Z',
    };

    let llamadaNum = 0;
    mockAdminClient.from.mockImplementation((tabla: string) => {
      if (tabla === 'servicios') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 'svc-1',
                  cliente_id: 'cliente-1',
                  estado: 'solicitado',
                  estado_pago: 'pagado',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (tabla === 'solicitudes_devolucion') {
        llamadaNum++;
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              // Primera consulta: no existe aún
              // Segunda consulta (tras fallo 23505): retorna devGanadora
              maybeSingle: vi.fn().mockResolvedValue({
                data: llamadaNum === 1 ? null : devGanadora,
                error: null,
              }),
            }),
          }),
          insert: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: null,
                error: { code: '23505', message: 'duplicate key value violates unique constraint' },
              }),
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
                  nombre: 'DANIEL',
                  apellido: 'CEBALLOS',
                  tipo_documento: 'CC',
                  numero_documento: '1053860037',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      return {};
    });

    const res = await useCase.execute('user-1', 'svc-1', {
      banco: 'Bancolombia',
      tipo_cuenta: 'Ahorros',
      numero_cuenta: '07000034384',
      confirmacion_cuenta: '07000034384',
    } as any);

    expect(res.radicado).toBe('DEV-20261106-00099');
    expect(res.aviso).toBe(MSG_DEVOLUCION_RADICADA);
  });
});

