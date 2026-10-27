import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SupabasePqrsRepositorio } from './supabase-pqrs.repositorio.js';

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(),
}));

describe('SupabasePqrsRepositorio', () => {
  const config = {
    getOrThrow: (key: string) =>
      key === 'SUPABASE_URL' ? 'https://test.supabase.co' : 'test-service-role-key',
  } as unknown as ConfigService;

  let mockFrom: ReturnType<typeof vi.fn>;

  const crearMocksParaTablas = (
    manejadores: Record<string, () => any>,
    authUserMock?: (uid: string) => any,
  ) => {
    mockFrom = vi.fn((tabla: string) => {
      if (manejadores[tabla]) {
        return manejadores[tabla]();
      }
      // Mock encadenable por defecto
      const builder: any = {
        select: vi.fn(() => builder),
        insert: vi.fn(() => builder),
        update: vi.fn(() => builder),
        eq: vi.fn(() => builder),
        or: vi.fn(() => builder),
        ilike: vi.fn(() => builder),
        in: vi.fn(() => builder),
        order: vi.fn(() => builder),
        range: vi.fn(() => builder),
        limit: vi.fn(() => builder),
        single: vi.fn(async () => ({ data: null, error: null })),
        maybeSingle: vi.fn(async () => ({ data: null, error: null })),
      };
      return builder;
    });

    vi.mocked(createClient).mockReturnValue({
      from: mockFrom,
      auth: {
        admin: {
          getUserById: vi.fn(async (uid: string) => ({
            data: authUserMock ? authUserMock(uid) : { user: null },
            error: null,
          })),
        },
      },
    } as any);
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('crear', () => {
    it('crea exitosamente una PQRS sin servicio asociado', async () => {
      const mockPqrsInsertada = {
        id: 'pqrs-123',
        radicado: 101,
        usuario_id: 'usr-1',
        servicio_id: null,
        tipo: 'peticion',
        asunto: 'Duda general',
        descripcion: 'Consulta sobre horarios de atención',
        estado: 'abierto',
        respuesta_admin: null,
        created_at: '2026-10-25T12:00:00Z',
        updated_at: '2026-10-25T12:00:00Z',
      };

      crearMocksParaTablas({
        pqrs: () => ({
          insert: vi.fn().mockReturnThis(),
          select: vi.fn().mockReturnThis(),
          single: vi.fn(async () => ({ data: mockPqrsInsertada, error: null })),
        }),
      });

      const repo = new SupabasePqrsRepositorio(config);
      const resultado = await repo.crear('usr-1', {
        tipo: 'peticion',
        asunto: 'Duda general',
        descripcion: 'Consulta sobre horarios de atención',
      });

      expect(resultado.radicado).toBe(101);
      expect(resultado.asunto).toBe('Duda general');
      expect(resultado.servicio_id).toBeNull();
    });

    it('valida pertenencia y crea exitosamente una PQRS asociada a un servicio del cliente', async () => {
      const mockPqrsInsertada = {
        id: 'pqrs-124',
        radicado: 102,
        usuario_id: 'usr-cliente',
        servicio_id: 'srv-999',
        tipo: 'reclamo',
        asunto: 'Lavado incompleto',
        descripcion: 'Faltó aspirar el baúl del auto.',
        estado: 'abierto',
        respuesta_admin: null,
        created_at: '2026-10-25T12:00:00Z',
        updated_at: '2026-10-25T12:00:00Z',
      };

      crearMocksParaTablas({
        clientes: () => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn(async () => ({ data: { id: 'cli-1' }, error: null })),
        }),
        conductores: () => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn(async () => ({ data: null, error: null })),
        }),
        servicios: () => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn(async () => ({
            data: { id: 'srv-999', cliente_id: 'cli-1', conductor_id: 'cond-2' },
            error: null,
          })),
        }),
        pqrs: () => ({
          insert: vi.fn().mockReturnThis(),
          select: vi.fn().mockReturnThis(),
          single: vi.fn(async () => ({ data: mockPqrsInsertada, error: null })),
        }),
      });

      const repo = new SupabasePqrsRepositorio(config);
      const resultado = await repo.crear('usr-cliente', {
        tipo: 'reclamo',
        asunto: 'Lavado incompleto',
        descripcion: 'Faltó aspirar el baúl del auto.',
        servicio_id: 'srv-999',
      });

      expect(resultado.radicado).toBe(102);
      expect(resultado.servicio_id).toBe('srv-999');
    });

    it('lanza BadRequestException si el servicio no pertenece al usuario solicitante', async () => {
      crearMocksParaTablas({
        clientes: () => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn(async () => ({ data: { id: 'cli-otro' }, error: null })),
        }),
        conductores: () => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn(async () => ({ data: null, error: null })),
        }),
        servicios: () => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn(async () => ({
            data: { id: 'srv-ajeno', cliente_id: 'cli-victima', conductor_id: 'cond-x' },
            error: null,
          })),
        }),
      });

      const repo = new SupabasePqrsRepositorio(config);
      await expect(
        repo.crear('usr-intruso', {
          tipo: 'queja',
          asunto: 'Intento de queja ajena',
          descripcion: 'El servicio ajeno tuvo problemas.',
          servicio_id: 'srv-ajeno',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('lanza BadRequestException si el servicio asociado no existe', async () => {
      crearMocksParaTablas({
        clientes: () => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn(async () => ({ data: { id: 'cli-1' }, error: null })),
        }),
        conductores: () => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn(async () => ({ data: null, error: null })),
        }),
        servicios: () => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn(async () => ({ data: null, error: null })),
        }),
      });

      const repo = new SupabasePqrsRepositorio(config);
      await expect(
        repo.crear('usr-1', {
          tipo: 'queja',
          asunto: 'Servicio inexistente',
          descripcion: 'Descripción de prueba para servicio inexistente.',
          servicio_id: 'srv-inexistente',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('listarPorUsuario y obtenerPorIdYUsuario', () => {
    it('retorna la lista de PQRS del usuario autenticado', async () => {
      const filas = [
        {
          id: 'p-1',
          radicado: 501,
          usuario_id: 'usr-1',
          servicio_id: null,
          tipo: 'peticion',
          asunto: 'Asunto 1',
          descripcion: 'Desc 1',
          estado: 'abierto',
          respuesta_admin: null,
          created_at: '2026-10-25T10:00:00Z',
          updated_at: '2026-10-25T10:00:00Z',
        },
      ];

      crearMocksParaTablas({
        pqrs: () => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          order: vi.fn(async () => ({ data: filas, error: null })),
        }),
      });

      const repo = new SupabasePqrsRepositorio(config);
      const res = await repo.listarPorUsuario('usr-1');
      expect(res).toHaveLength(1);
      expect(res[0].radicado).toBe(501);
    });

    it('lanza NotFoundException si la PQRS no existe o no pertenece al usuario', async () => {
      crearMocksParaTablas({
        pqrs: () => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn(async () => ({ data: null, error: null })),
        }),
      });

      const repo = new SupabasePqrsRepositorio(config);
      await expect(repo.obtenerPorIdYUsuario('p-invalida', 'usr-1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('adminListar y sanitización de búsqueda', () => {
    it('sanitiza caracteres especiales y busca por radicado numérico si el término es un entero', async () => {
      const orMock = vi.fn().mockReturnThis();
      const orderMock = vi.fn().mockReturnThis();
      const rangeMock = vi.fn(async () => ({ data: [], count: 0, error: null }));

      crearMocksParaTablas({
        pqrs: () => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          or: orMock,
          ilike: vi.fn().mockReturnThis(),
          order: orderMock,
          range: rangeMock,
        }),
        clientes: () => ({
          select: vi.fn().mockReturnThis(),
          in: vi.fn(async () => ({ data: [], error: null })),
        }),
        conductores: () => ({
          select: vi.fn().mockReturnThis(),
          in: vi.fn(async () => ({ data: [], error: null })),
        }),
      });

      const repo = new SupabasePqrsRepositorio(config);
      await repo.adminListar({ buscar: ' 88,()% ' });

      expect(orMock).toHaveBeenCalledWith('radicado.eq.88,asunto.ilike.%88%');
    });

    it('sanitiza caracteres y busca con ilike en asunto si el término no es numérico', async () => {
      const ilikeMock = vi.fn().mockReturnThis();
      const orderMock = vi.fn().mockReturnThis();
      const rangeMock = vi.fn(async () => ({ data: [], count: 0, error: null }));

      crearMocksParaTablas({
        pqrs: () => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          ilike: ilikeMock,
          order: orderMock,
          range: rangeMock,
        }),
        clientes: () => ({
          select: vi.fn().mockReturnThis(),
          in: vi.fn(async () => ({ data: [], error: null })),
        }),
        conductores: () => ({
          select: vi.fn().mockReturnThis(),
          in: vi.fn(async () => ({ data: [], error: null })),
        }),
      });

      const repo = new SupabasePqrsRepositorio(config);
      await repo.adminListar({ buscar: "demora'%" });

      expect(ilikeMock).toHaveBeenCalledWith('asunto', '%demora%');
    });
  });

  describe('adminActualizar y obtenerContextoNotificacion', () => {
    it('actualiza el estado y respuesta, retornando el detalle hidratado', async () => {
      const filaPqrs = {
        id: 'p-actualizar',
        radicado: 700,
        usuario_id: 'usr-cli',
        servicio_id: null,
        tipo: 'queja',
        asunto: 'Demora',
        descripcion: 'Demora prolongada',
        estado: 'resuelto',
        respuesta_admin: 'Disculpas por el inconveniente.',
        created_at: '2026-10-25T10:00:00Z',
        updated_at: '2026-10-25T11:00:00Z',
      };

      crearMocksParaTablas({
        pqrs: () => ({
          update: vi.fn().mockReturnThis(),
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn(async () => ({ data: filaPqrs, error: null })),
        }),
        clientes: () => ({
          select: vi.fn().mockReturnThis(),
          in: vi.fn(async () => ({
            data: [{ user_id: 'usr-cli', nombre: 'Ana', apellido: 'Gómez', correo: 'ana@ejemplo.com' }],
            error: null,
          })),
        }),
        conductores: () => ({
          select: vi.fn().mockReturnThis(),
          in: vi.fn(async () => ({ data: [], error: null })),
        }),
      });

      const repo = new SupabasePqrsRepositorio(config);
      const resultado = await repo.adminActualizar('p-actualizar', {
        estado: 'resuelto',
        respuesta_admin: 'Disculpas por el inconveniente.',
      });

      expect(resultado.estado).toBe('resuelto');
      expect(resultado.respuesta_admin).toBe('Disculpas por el inconveniente.');
      expect(resultado.usuario?.nombre).toBe('Ana');
      expect(resultado.usuario?.email).toBe('ana@ejemplo.com');
    });

    it('obtenerContextoNotificacion resuelve el nombre del cliente y resumen del servicio', async () => {
      crearMocksParaTablas({
        clientes: () => ({
          select: vi.fn().mockReturnThis(),
          in: vi.fn(async () => ({
            data: [{ user_id: 'usr-1', nombre: 'Pedro', apellido: 'Ramírez', correo: 'pedro@correo.com' }],
            error: null,
          })),
        }),
        conductores: () => ({
          select: vi.fn().mockReturnThis(),
          in: vi.fn(async () => ({ data: [], error: null })),
        }),
        servicios: () => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn(async () => ({
            data: {
              id: 'srv-1',
              estado: 'finalizado',
              tipos_lavado: { nombre: 'Lavado Completo' },
              vehiculos: { placa: 'XYZ789' },
            },
            error: null,
          })),
        }),
      });

      const repo = new SupabasePqrsRepositorio(config);
      const ctx = await repo.obtenerContextoNotificacion('usr-1', 'srv-1');

      expect(ctx.solicitanteNombre).toBe('Pedro Ramírez (Cliente)');
      expect(ctx.solicitanteEmail).toBe('pedro@correo.com');
      expect(ctx.servicioResumen).toBe('Lavado Completo • Placa: XYZ789 (finalizado)');
    });

    it('hidrata correctamente los datos de un conductor y su correo desde auth.users', async () => {
      const filaPqrs = {
        id: 'p-conductor',
        radicado: 900,
        usuario_id: 'usr-cond',
        servicio_id: null,
        tipo: 'reclamo',
        asunto: 'Inconsistencia en comisión',
        descripcion: 'El pago del servicio no refleja la tarifa correcta.',
        estado: 'cerrado',
        respuesta_admin: 'Se ha ajustado el balance de tu cuenta.',
        created_at: '2026-10-25T10:00:00Z',
        updated_at: '2026-10-25T11:00:00Z',
      };

      crearMocksParaTablas(
        {
          pqrs: () => ({
            update: vi.fn().mockReturnThis(),
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn(async () => ({ data: filaPqrs, error: null })),
          }),
          clientes: () => ({
            select: vi.fn().mockReturnThis(),
            in: vi.fn(async () => ({ data: [], error: null })),
          }),
          conductores: () => ({
            select: vi.fn().mockReturnThis(),
            in: vi.fn(async () => ({
              data: [{ user_id: 'usr-cond', nombre: 'Juan', apellido: 'Pérez' }],
              error: null,
            })),
          }),
        },
        (uid: string) => ({
          user: {
            id: uid,
            email: 'juan.perez@conductor.com',
            phone: '+573109998877',
            app_metadata: { role: 'conductor' },
          },
        }),
      );

      const repo = new SupabasePqrsRepositorio(config);
      const resultado = await repo.adminActualizar('p-conductor', {
        estado: 'cerrado',
        respuesta_admin: 'Se ha ajustado el balance de tu cuenta.',
      });

      expect(resultado.usuario?.rol).toBe('conductor');
      expect(resultado.usuario?.nombre).toBe('Juan');
      expect(resultado.usuario?.apellido).toBe('Pérez');
      expect(resultado.usuario?.email).toBe('juan.perez@conductor.com');
      expect(resultado.usuario?.telefono).toBe('+573109998877');

      const ctx = await repo.obtenerContextoNotificacion('usr-cond');
      expect(ctx.solicitanteNombre).toBe('Juan Pérez (Conductor)');
      expect(ctx.solicitanteEmail).toBe('juan.perez@conductor.com');
    });
  });
});
