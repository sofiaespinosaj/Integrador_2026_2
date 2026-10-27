import { describe, expect, it, vi } from 'vitest';
import { PqrsController } from './pqrs.controller.js';
import type { PqrsService } from '../application/pqrs.service.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { CrearPqrsDto } from './dto/crear-pqrs.dto.js';
import type { Pqrs } from '../domain/pqrs.js';

describe('PqrsController', () => {
  const mockPqrs: Pqrs = {
    id: '11111111-1111-1111-1111-111111111111',
    radicado: 1001,
    usuario_id: 'user-123',
    servicio_id: null,
    tipo: 'peticion',
    asunto: 'Consulta sobre factura',
    descripcion: 'Quisiera conocer el detalle de la factura.',
    estado: 'abierto',
    respuesta_admin: null,
    created_at: '2026-10-24T12:00:00Z',
    updated_at: '2026-10-24T12:00:00Z',
  };

  const mockUser: AuthUser = {
    id: 'user-123',
    email: 'usuario@correo.com',
    role: 'cliente',
  } as AuthUser;

  const mockService = {
    crear: vi.fn(async () => mockPqrs),
    listarPorUsuario: vi.fn(async () => [mockPqrs]),
    obtenerPorIdYUsuario: vi.fn(async () => mockPqrs),
    listarServiciosAsociables: vi.fn(async () => []),
  } as unknown as PqrsService;

  it('debe radicar una nueva PQRS delegando a PqrsService.crear', async () => {
    const controller = new PqrsController(mockService);
    const dto: CrearPqrsDto = {
      tipo: 'peticion',
      asunto: 'Consulta sobre factura',
      descripcion: 'Quisiera conocer el detalle de la factura.',
    };

    const resultado = await controller.radicar(mockUser, dto);

    expect(mockService.crear).toHaveBeenCalledWith('user-123', dto);
    expect(resultado).toEqual(mockPqrs);
  });

  it('debe listar las PQRS del usuario autenticado', async () => {
    const controller = new PqrsController(mockService);
    const resultado = await controller.misPqrs(mockUser);

    expect(mockService.listarPorUsuario).toHaveBeenCalledWith('user-123');
    expect(resultado).toEqual([mockPqrs]);
  });

  it('debe listar los servicios asociables para el usuario autenticado', async () => {
    const controller = new PqrsController(mockService);
    const resultado = await controller.serviciosAsociables(mockUser);

    expect(mockService.listarServiciosAsociables).toHaveBeenCalledWith('user-123');
    expect(resultado).toEqual([]);
  });

  it('debe obtener el detalle de una PQRS por ID para el usuario autenticado', async () => {
    const controller = new PqrsController(mockService);
    const resultado = await controller.obtenerDetalle(mockUser, '11111111-1111-1111-1111-111111111111');

    expect(mockService.obtenerPorIdYUsuario).toHaveBeenCalledWith('11111111-1111-1111-1111-111111111111', 'user-123');
    expect(resultado).toEqual(mockPqrs);
  });
});
