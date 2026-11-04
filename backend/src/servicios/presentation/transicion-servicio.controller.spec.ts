import { ForbiddenException } from '@nestjs/common';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TransicionServicioController } from './transicion-servicio.controller.js';
import type { CambiarEstadoServicioUseCase } from '../application/cambiar-estado-servicio.use-case.js';
import type { RegistrarLlegadaLavaderoUseCase } from '../application/registrar-llegada-lavadero.use-case.js';
import type { IniciarLavadoUseCase } from '../application/iniciar-lavado.use-case.js';
import type { RegistrarEvidenciaAdicionalUseCase } from '../application/registrar-evidencia-adicional.use-case.js';
import type { FinalizarLavadoUseCase } from '../application/finalizar-lavado.use-case.js';
import type { EvidenciasLavadoRepositorio } from '../domain/evidencias-lavado.repositorio.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

describe('TransicionServicioController', () => {
  let controller: TransicionServicioController;
  let cambiarEstado: { execute: ReturnType<typeof vi.fn> };
  let registrarLlegada: { execute: ReturnType<typeof vi.fn> };
  let iniciarLavado: { execute: ReturnType<typeof vi.fn> };
  let registrarEvidenciaAdicional: { execute: ReturnType<typeof vi.fn> };
  let finalizarLavado: { execute: ReturnType<typeof vi.fn> };
  let evidenciasRepo: { verificarConductorAsignado: ReturnType<typeof vi.fn>; listarPorServicio: ReturnType<typeof vi.fn> };
  let listarEvidenciasCliente: { execute: ReturnType<typeof vi.fn> };
  let finalizarServicioConforme: { execute: ReturnType<typeof vi.fn> };

  const SERVICIO_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const CONDUCTOR_USER: AuthUser = {
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    email: 'conductor@lavacart.com',
    role: 'conductor',
  };
  const ADMIN_USER: AuthUser = {
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    email: 'admin@lavacart.com',
    role: 'admin',
  };
  const CLIENTE_USER: AuthUser = {
    id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    email: 'cliente@lavacart.com',
    role: 'cliente',
  };

  beforeEach(() => {
    cambiarEstado = { execute: vi.fn() };
    registrarLlegada = { execute: vi.fn() };
    iniciarLavado = { execute: vi.fn() };
    registrarEvidenciaAdicional = { execute: vi.fn() };
    finalizarLavado = { execute: vi.fn() };
    evidenciasRepo = {
      verificarConductorAsignado: vi.fn(),
      listarPorServicio: vi.fn(),
    };
    listarEvidenciasCliente = { execute: vi.fn() };
    finalizarServicioConforme = { execute: vi.fn() };

    controller = new TransicionServicioController(
      cambiarEstado as unknown as CambiarEstadoServicioUseCase,
      registrarLlegada as unknown as RegistrarLlegadaLavaderoUseCase,
      iniciarLavado as unknown as IniciarLavadoUseCase,
      registrarEvidenciaAdicional as unknown as RegistrarEvidenciaAdicionalUseCase,
      finalizarLavado as unknown as FinalizarLavadoUseCase,
      evidenciasRepo as unknown as EvidenciasLavadoRepositorio,
      listarEvidenciasCliente as unknown as any,
      finalizarServicioConforme as unknown as any,
    );
  });

  it('delega en registrarLlegada al invocar llegadaLavadero', async () => {
    registrarLlegada.execute.mockResolvedValue({
      resultado: 'cambiado',
      estado: 'en_lavadero',
    });

    const res = await controller.llegadaLavadero(CONDUCTOR_USER, SERVICIO_ID);

    expect(res).toEqual({
      resultado: 'cambiado',
      estado: 'en_lavadero',
    });
    expect(registrarLlegada.execute).toHaveBeenCalledWith({
      servicioId: SERVICIO_ID,
      conductorUserId: CONDUCTOR_USER.id,
    });
  });

  it('delega en iniciarLavado al invocar iniciarLavado', async () => {
    const dto = {
      evidencias: [
        {
          archivoPath: 'servicios/srv-123/ev-1.jpg',
          tipo: 'foto' as const,
          nota: 'Vehículo recibido en lavadero',
        },
      ],
    };

    iniciarLavado.execute.mockResolvedValue({
      resultado: 'cambiado',
      estado: 'lavado_en_proceso',
      evidenciasRegistradas: 1,
    });

    const res = await controller.iniciarLavado(CONDUCTOR_USER, SERVICIO_ID, dto);

    expect(res).toEqual({
      resultado: 'cambiado',
      estado: 'lavado_en_proceso',
      evidenciasRegistradas: 1,
    });
    expect(iniciarLavado.execute).toHaveBeenCalledWith({
      servicioId: SERVICIO_ID,
      conductorUserId: CONDUCTOR_USER.id,
      evidencias: dto.evidencias,
    });
  });

  it('delega en registrarEvidenciaAdicional al invocar evidenciaAdicional', async () => {
    const dto = {
      tipo: 'video' as const,
      archivoPath: 'servicios/srv-123/video.mp4',
      nota: 'Secado de rines',
    };

    registrarEvidenciaAdicional.execute.mockResolvedValue({
      resultado: 'registrado',
      evidencia: { id: 'evi-1', ...dto },
    });

    const res = await controller.evidenciaAdicional(CONDUCTOR_USER, SERVICIO_ID, dto);

    expect(res).toEqual({
      resultado: 'registrado',
      evidencia: { id: 'evi-1', ...dto },
    });
    expect(registrarEvidenciaAdicional.execute).toHaveBeenCalledWith({
      servicioId: SERVICIO_ID,
      conductorUserId: CONDUCTOR_USER.id,
      tipo: dto.tipo,
      archivoPath: dto.archivoPath,
      nota: dto.nota,
    });
  });

  it('delega en finalizarLavado al invocar finalizarLavado', async () => {
    const dto = {
      archivoPath: 'servicios/srv-123/final.jpg',
      nota: 'Vehículo listo',
    };

    finalizarLavado.execute.mockResolvedValue({
      resultado: 'cambiado',
      estado: 'lavado_terminado',
    });

    const res = await controller.finalizarLavado(CONDUCTOR_USER, SERVICIO_ID, dto);

    expect(res).toEqual({
      resultado: 'cambiado',
      estado: 'lavado_terminado',
    });
    expect(finalizarLavado.execute).toHaveBeenCalledWith({
      servicioId: SERVICIO_ID,
      conductorUserId: CONDUCTOR_USER.id,
      archivoPath: dto.archivoPath,
      nota: dto.nota,
    });
  });

  it('listarEvidencias permite acceso al conductor asignado', async () => {
    evidenciasRepo.verificarConductorAsignado.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });
    evidenciasRepo.listarPorServicio.mockResolvedValue([
      { id: 'evi-1', servicioId: SERVICIO_ID, tipo: 'foto', archivoPath: 'servicios/srv-123/f.jpg', urlFirmada: 'https://storage.supabase.co/f.jpg', nota: null, subidoPor: 'c-1', publicado: true },
    ]);

    const res = await controller.listarEvidencias(CONDUCTOR_USER, SERVICIO_ID);

    expect(res).toHaveLength(1);
    expect(evidenciasRepo.listarPorServicio).toHaveBeenCalledWith(SERVICIO_ID);
  });

  it('listarEvidencias rechaza con 403 (Anti-IDOR) al conductor no asignado', async () => {
    evidenciasRepo.verificarConductorAsignado.mockResolvedValue({
      asignado: false,
      conductorId: 'otro-conductor',
      estado: 'lavado_en_proceso',
    });

    await expect(controller.listarEvidencias(CONDUCTOR_USER, SERVICIO_ID)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('listarEvidencias permite acceso a usuarios con rol admin sin validar conductor_id', async () => {
    evidenciasRepo.listarPorServicio.mockResolvedValue([]);

    const res = await controller.listarEvidencias(ADMIN_USER, SERVICIO_ID);

    expect(res).toEqual([]);
    expect(evidenciasRepo.verificarConductorAsignado).not.toHaveBeenCalled();
    expect(evidenciasRepo.listarPorServicio).toHaveBeenCalledWith(SERVICIO_ID);
  });

  it('listarEvidencias delega en ListarEvidenciasClienteUseCase para usuarios con rol cliente', async () => {
    const mockClienteEvidencias = [
      { id: 'evi-c1', servicioId: SERVICIO_ID, tipo: 'foto', urlFirmada: 'https://test/foto.jpg', nota: 'Avance', creadoAt: '2026-10-20T10:00:00Z' },
    ];
    listarEvidenciasCliente.execute.mockResolvedValue(mockClienteEvidencias);

    const res = await controller.listarEvidencias(CLIENTE_USER, SERVICIO_ID);

    expect(res).toEqual(mockClienteEvidencias);
    expect(listarEvidenciasCliente.execute).toHaveBeenCalledWith(CLIENTE_USER.id, SERVICIO_ID);
  });

  it('delega en finalizarServicioConforme al invocar confirmarEntrega (HU22)', async () => {
    const mockResultado = {
      finalizado: true,
      servicioId: SERVICIO_ID,
      estado: 'servicio_finalizado',
      liquidacion: {
        montoTotal: 32000,
        comisionAdmin: 11200,
        montoLavadero: 12800,
        montoConductor: 8000,
        porcentajeAdmin: 35,
        porcentajeLavadero: 40,
        porcentajeConductor: 25,
      },
      finalizadoAt: '2026-11-04T14:00:00Z',
    };
    finalizarServicioConforme.execute.mockResolvedValue(mockResultado);

    const dto = { latitud: 5.068, longitud: -75.517 };
    const res = await controller.confirmarEntrega(CONDUCTOR_USER, SERVICIO_ID, dto);

    expect(res).toEqual(mockResultado);
    expect(finalizarServicioConforme.execute).toHaveBeenCalledWith({
      servicioId: SERVICIO_ID,
      conductorUserId: CONDUCTOR_USER.id,
      coordenadas: dto,
    });
  });

  it('lanza HttpException(TOO_MANY_REQUESTS) tras 10 intentos en menos de un minuto (limitador anti-spam)', async () => {
    finalizarServicioConforme.execute.mockResolvedValue({ finalizado: true });
    const dto = { latitud: 5.068, longitud: -75.517 };

    // Consumir los 10 intentos permitidos
    for (let i = 0; i < 10; i++) {
      await controller.confirmarEntrega(CONDUCTOR_USER, SERVICIO_ID, dto);
    }

    // El intento 11 debe ser bloqueado con 429
    let errorLanzado: any;
    try {
      await controller.confirmarEntrega(CONDUCTOR_USER, SERVICIO_ID, dto);
    } catch (err) {
      errorLanzado = err;
    }

    expect(errorLanzado).toBeDefined();
    expect(errorLanzado.getStatus?.()).toBe(429);
  });
});
