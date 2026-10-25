import { describe, expect, it, vi } from 'vitest';
import { AdminPqrsController } from './admin-pqrs.controller.js';
import type { PqrsService } from '../application/pqrs.service.js';
import type { ConsultarPqrsDto } from './dto/consultar-pqrs.dto.js';
import type { ActualizarPqrsAdminDto } from './dto/actualizar-pqrs-admin.dto.js';
import type { PqrsDetalleAdmin, Pqrs } from '../domain/pqrs.js';

describe('AdminPqrsController', () => {
  const mockPqrs: Pqrs = {
    id: '22222222-2222-2222-2222-222222222222',
    radicado: 2002,
    usuario_id: 'user-456',
    servicio_id: null,
    tipo: 'queja',
    asunto: 'Conductor retrasado',
    descripcion: 'El conductor demoró 40 minutos.',
    estado: 'en_proceso',
    respuesta_admin: 'Estamos gestionando el caso.',
    created_at: '2026-10-24T10:00:00Z',
    updated_at: '2026-10-24T11:00:00Z',
  };

  const mockDetalle: PqrsDetalleAdmin = {
    ...mockPqrs,
    usuario: {
      id: 'user-456',
      nombre: 'Juan',
      apellido: 'Perez',
      email: 'juan@correo.com',
      telefono: '3001234567',
      rol: 'cliente',
    },
    servicio: null,
  };

  const mockService = {
    adminListar: vi.fn(async () => ({ items: [mockDetalle], total: 1 })),
    adminObtenerDetalle: vi.fn(async () => mockDetalle),
    adminActualizar: vi.fn(async () => mockPqrs),
  } as unknown as PqrsService;

  it('debe listar las PQRS para administración con filtros', async () => {
    const controller = new AdminPqrsController(mockService);
    const filtros: ConsultarPqrsDto = {
      estado: 'en_proceso',
      page: 1,
      limit: 10,
    };

    const resultado = await controller.listar(filtros);

    expect(mockService.adminListar).toHaveBeenCalledWith(filtros);
    expect(resultado).toEqual({ items: [mockDetalle], total: 1 });
  });

  it('debe obtener el detalle administrativo de una PQRS', async () => {
    const controller = new AdminPqrsController(mockService);
    const resultado = await controller.detalle('22222222-2222-2222-2222-222222222222');

    expect(mockService.adminObtenerDetalle).toHaveBeenCalledWith('22222222-2222-2222-2222-222222222222');
    expect(resultado).toEqual(mockDetalle);
  });

  it('debe actualizar el estado y respuesta de una PQRS', async () => {
    const controller = new AdminPqrsController(mockService);
    const dto: ActualizarPqrsAdminDto = {
      estado: 'resuelto',
      respuesta_admin: 'Se ha reembolsado la tarifa.',
    };

    const resultado = await controller.actualizar('22222222-2222-2222-2222-222222222222', dto);

    expect(mockService.adminActualizar).toHaveBeenCalledWith('22222222-2222-2222-2222-222222222222', dto);
    expect(resultado).toEqual(mockPqrs);
  });
});
