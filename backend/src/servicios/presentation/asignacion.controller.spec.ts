import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AsignacionController } from './asignacion.controller.js';
import { AsignacionService } from '../application/asignacion.service.js';
import { AsignacionBroadcastGateway } from '../application/asignacion-broadcast.gateway.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

describe('AsignacionController', () => {
  let controller: AsignacionController;
  let asignacionService: AsignacionService;
  let broadcast: AsignacionBroadcastGateway;
  let configService: ConfigService;

  const mockUser: AuthUser = {
    id: 'user-uuid-1',
    email: 'conductor@lavacarti.com',
    role: 'conductor',
  };

  const servicioId = 'a0000000-0000-0000-0000-000000000001';
  const conductorId = 'c0000000-0000-0000-0000-000000000001';

  beforeEach(() => {
    asignacionService = {
      tryAcquireWinner: vi.fn(),
      revertirWinner: vi.fn(),
      limpiar: vi.fn(),
      rechazarOferta: vi.fn(),
    } as unknown as AsignacionService;

    broadcast = {
      broadcastOferta: vi.fn(),
      broadcastEstado: vi.fn(),
    } as unknown as AsignacionBroadcastGateway;

    configService = {
      getOrThrow: vi.fn().mockImplementation((key: string) => {
        if (key === 'SUPABASE_URL') return 'https://test.supabase.co';
        if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'test-key';
        return '';
      }),
    } as unknown as ConfigService;

    controller = new AsignacionController(asignacionService, broadcast, configService);
  });

  it('debe estar definido', () => {
    expect(controller).toBeDefined();
  });

  it('lanza NotFoundException si el usuario no tiene perfil de conductor', async () => {
    // Mock de Supabase admin retornando perfil nulo
    (controller as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: null }),
          }),
        }),
      }),
    };

    await expect(controller.aceptar(mockUser, servicioId)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('lanza 409 Conflict si pierde el lock optimista en Redis (otro conductor ganó)', async () => {
    (controller as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: { id: conductorId } }),
          }),
        }),
      }),
    };

    vi.mocked(asignacionService.tryAcquireWinner).mockResolvedValue(false);

    await expect(controller.aceptar(mockUser, servicioId)).rejects.toThrow(
      ConflictException,
    );
    expect(asignacionService.tryAcquireWinner).toHaveBeenCalledWith(servicioId, conductorId);
  });

  it('lanza 409 y revierte el lock de Redis si la base de datos no actualiza filas (CAS)', async () => {
    (controller as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'conductores') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { id: conductorId } }),
              }),
            }),
          };
        }
        if (table === 'servicios') {
          return {
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  select: vi.fn().mockResolvedValue({ data: [], error: null }), // 0 filas
                }),
              }),
            }),
          };
        }
        return {};
      }),
    };

    vi.mocked(asignacionService.tryAcquireWinner).mockResolvedValue(true);

    await expect(controller.aceptar(mockUser, servicioId)).rejects.toThrow(
      ConflictException,
    );
    expect(asignacionService.revertirWinner).toHaveBeenCalledWith(servicioId);
  });

  it('adjudica con éxito el servicio, limpia Redis y emite broadcast en tiempo real', async () => {
    (controller as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'conductores') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { id: conductorId } }),
              }),
            }),
          };
        }
        if (table === 'servicios') {
          return {
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  select: vi.fn().mockResolvedValue({
                    data: [{ id: servicioId, estado: 'conductor_asignado', conductor_id: conductorId }],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        return {};
      }),
    };

    vi.mocked(asignacionService.tryAcquireWinner).mockResolvedValue(true);

    const respuesta = await controller.aceptar(mockUser, servicioId);

    expect(respuesta).toEqual({
      ok: true,
      resultado: 'asignado',
      estado: 'conductor_asignado',
      servicioId,
      conductorId,
    });

    expect(asignacionService.limpiar).toHaveBeenCalledWith(servicioId);
    expect(broadcast.broadcastEstado).toHaveBeenCalledWith({
      servicioId,
      nuevoEstado: 'conductor_asignado',
      conductorId,
    });
  });

  it('rechazar invoca rechazarOferta en AsignacionService y devuelve ok', async () => {
    (controller as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: { id: conductorId } }),
          }),
        }),
      }),
    };

    const respuesta = await controller.rechazar(mockUser, servicioId);
    expect(respuesta).toEqual({ ok: true, rechazado: true });
    expect(asignacionService.rechazarOferta).toHaveBeenCalledWith(servicioId, conductorId);
  });
});
