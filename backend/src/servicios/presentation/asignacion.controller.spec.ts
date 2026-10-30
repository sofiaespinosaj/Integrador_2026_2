import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AsignacionController } from './asignacion.controller.js';
import { AsignacionService } from '../application/asignacion.service.js';
import { AsignacionBroadcastGateway } from '../application/asignacion-broadcast.gateway.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

// UPDATE simulado de servicios: registra cada filtro .eq() y devuelve `resultado` en select().
function updateServicios(resultado: { data: unknown; error: unknown }) {
  const filtros: Array<[string, unknown]> = [];
  const cadena = {
    eq: vi.fn((columna: string, valor: unknown) => {
      filtros.push([columna, valor]);
      return cadena;
    }),
    select: vi.fn().mockResolvedValue(resultado),
  };
  return { tabla: { update: vi.fn().mockReturnValue(cadena) }, filtros };
}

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
      notificarClienteConductorAsignado: vi.fn().mockResolvedValue(undefined),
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
          return updateServicios({ data: [], error: null }).tabla; // 0 filas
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

  it('HU21: solo adjudica un servicio solicitado CON el pago aprobado; uno sin pagar responde 409 y libera el lock', async () => {
    // La base no devuelve filas porque el filtro estado_pago = 'pagado' no coincide (servicio pendiente de pago).
    const servicios = updateServicios({ data: [], error: null });
    (controller as unknown as { admin: unknown }).admin = {
      from: vi.fn().mockImplementation((table: string) =>
        table === 'conductores'
          ? {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: { id: conductorId } }),
                }),
              }),
            }
          : servicios.tabla,
      ),
    };
    vi.mocked(asignacionService.tryAcquireWinner).mockResolvedValue(true);

    await expect(controller.aceptar(mockUser, servicioId)).rejects.toThrow('El servicio ya no está disponible para asignación');
    expect(servicios.filtros).toEqual([
      ['id', servicioId],
      ['estado', 'solicitado'],
      ['estado_pago', 'pagado'],
    ]);
    expect(asignacionService.revertirWinner).toHaveBeenCalledWith(servicioId);
    expect(asignacionService.limpiar).not.toHaveBeenCalled();
    expect(broadcast.broadcastEstado).not.toHaveBeenCalled();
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
          return updateServicios({
            data: [{ id: servicioId, estado: 'conductor_asignado', conductor_id: conductorId }],
            error: null,
          }).tabla;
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

    // HU10: se dispara el correo al cliente (asíncrono)
    await new Promise((r) => setImmediate(r));
    expect(asignacionService.notificarClienteConductorAsignado).toHaveBeenCalledWith(servicioId, conductorId);
  });

  it('HU10: si el envío del correo falla, la respuesta al conductor sigue siendo exitosa', async () => {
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
        return updateServicios({
          data: [{ id: servicioId, estado: 'conductor_asignado', conductor_id: conductorId }],
          error: null,
        }).tabla;
      }),
    };

    vi.mocked(asignacionService.tryAcquireWinner).mockResolvedValue(true);
    vi.mocked(asignacionService.notificarClienteConductorAsignado).mockRejectedValue(new Error('SMTP caído'));

    const respuesta = await controller.aceptar(mockUser, servicioId);
    await new Promise((r) => setImmediate(r));

    expect(respuesta).toMatchObject({ ok: true, estado: 'conductor_asignado' });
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
