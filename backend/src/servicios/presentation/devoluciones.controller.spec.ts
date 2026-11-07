import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DevolucionesController } from './devoluciones.controller.js';
import type { CotizarDevolucionUseCase } from '../application/cotizar-devolucion.use-case.js';
import type { RadicarDevolucionUseCase } from '../application/radicar-devolucion.use-case.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { RadicarDevolucionDto } from './dto/radicar-devolucion.dto.js';

describe('DevolucionesController (HU42)', () => {
  let controller: DevolucionesController;
  let mockCotizarUseCase: CotizarDevolucionUseCase;
  let mockRadicarUseCase: RadicarDevolucionUseCase;

  const mockUser: AuthUser = {
    id: 'user-cli-1',
    role: 'cliente',
    email: 'cliente@test.com',
  } as any;

  beforeEach(() => {
    mockCotizarUseCase = {
      execute: vi.fn(),
    } as any;

    mockRadicarUseCase = {
      execute: vi.fn(),
      consultar: vi.fn(),
    } as any;

    controller = new DevolucionesController(mockCotizarUseCase, mockRadicarUseCase);
  });

  it('GET :id/cotizar-devolucion delega al caso de uso de cotización', async () => {
    const mockCotizacion = {
      servicioId: 'svc-1',
      montoPagado: 50000,
      esCancelacionTardia: false,
      porcentajePenalizacion: 0,
      montoPenalizacion: 0,
      montoADevolver: 50000,
      minutosRestantes: 180,
      umbralMinutos: 120,
      politicaTexto: '100% reembolso',
      datosPrecargados: {
        titularNombre: 'Carlos Gomez',
        tipoDocumento: 'CC',
        numeroDocumento: '123456',
        correoNotificacion: 'carlos@test.com',
        tieneCuentaPrevia: false,
      },
    };

    vi.mocked(mockCotizarUseCase.execute).mockResolvedValue(mockCotizacion as any);

    const res = await controller.cotizarDevolucion(mockUser, 'svc-1');
    expect(res).toEqual(mockCotizacion);
    expect(mockCotizarUseCase.execute).toHaveBeenCalledWith('user-cli-1', 'svc-1');
  });

  it('POST :id/radicar-devolucion delega al caso de uso con el DTO correspondiente', async () => {
    const dto: RadicarDevolucionDto = {
      banco: 'Bancolombia',
      tipo_cuenta: 'Ahorros',
      numero_cuenta: '1234567890',
      confirmacion_cuenta: '1234567890',
      motivo_cancelacion: 'Cambio de planes',
    };

    const mockRespuesta = {
      id: 'dev-1',
      radicado: 'DEV-20261106-00001',
      servicioId: 'svc-1',
      clienteId: 'cli-1',
      montoPagado: 50000,
      esCancelacionTardia: false,
      porcentajePenalizacion: 0,
      montoPenalizacion: 0,
      montoADevolver: 50000,
      titularNombre: 'Carlos Gomez',
      tipoDocumento: 'CC',
      numeroDocumento: '123456',
      banco: 'Bancolombia',
      tipoCuenta: 'Ahorros',
      numeroCuentaMascara: '****7890',
      correoNotificacion: 'carlos@test.com',
      estado: 'pendiente',
      aviso: 'Su solicitud de reembolso ha sido enviada.',
      createdAt: '2026-11-06T10:00:00.000Z',
    };

    vi.mocked(mockRadicarUseCase.execute).mockResolvedValue(mockRespuesta as any);

    const res = await controller.radicarDevolucion(mockUser, 'svc-1', dto);
    expect(res).toEqual(mockRespuesta);
    expect(mockRadicarUseCase.execute).toHaveBeenCalledWith('user-cli-1', 'svc-1', dto);
  });

  it('GET :id/devolucion delega a la consulta de radicado', async () => {
    vi.mocked(mockRadicarUseCase.consultar).mockResolvedValue(null);

    const res = await controller.consultarDevolucion(mockUser, 'svc-1');
    expect(res).toBeNull();
    expect(mockRadicarUseCase.consultar).toHaveBeenCalledWith('user-cli-1', 'svc-1');
  });

  it('GET mis-devoluciones delega a listarPorUsuario', async () => {
    mockRadicarUseCase.listarPorUsuario = vi.fn().mockResolvedValue([]);

    const res = await controller.listarMisDevoluciones(mockUser);
    expect(res).toEqual([]);
    expect(mockRadicarUseCase.listarPorUsuario).toHaveBeenCalledWith('user-cli-1');
  });
});

