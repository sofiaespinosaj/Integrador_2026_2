import { describe, expect, it, vi } from 'vitest';
import { PqrsService } from './pqrs.service.js';
import type { SupabasePqrsRepositorio } from '../infrastructure/supabase-pqrs.repositorio.js';
import type { TwilioNotificationService } from '../../verificaciones/twilio-notification.service.js';
import type { Pqrs, PqrsDetalleAdmin } from '../domain/pqrs.js';

describe('PqrsService', () => {
  const mockPqrs: Pqrs = {
    id: '33333333-3333-3333-3333-333333333333',
    radicado: 3003,
    usuario_id: 'user-789',
    servicio_id: 'serv-001',
    tipo: 'reclamo',
    asunto: 'Cobro duplicado',
    descripcion: 'Se cobró dos veces la tarifa.',
    estado: 'abierto',
    respuesta_admin: null,
    created_at: '2026-10-24T12:00:00Z',
    updated_at: '2026-10-24T12:00:00Z',
  };

  const mockRepo = {
    crear: vi.fn(async () => mockPqrs),
    listarPorUsuario: vi.fn(async () => [mockPqrs]),
    obtenerPorIdYUsuario: vi.fn(async () => mockPqrs),
    listarServiciosAsociables: vi.fn(async () => []),
    adminListar: vi.fn(async () => ({ items: [], total: 0 })),
    adminObtenerDetalle: vi.fn(async () => ({ ...mockPqrs, usuario: null, servicio: null } as PqrsDetalleAdmin)),
    adminActualizar: vi.fn(
      async () =>
        ({
          ...mockPqrs,
          estado: 'resuelto' as const,
          respuesta_admin: 'Respuesta oficial',
          usuario: {
            id: 'user-789',
            nombre: 'Carlos',
            apellido: 'Pérez',
            email: 'carlos@ejemplo.com',
          },
        }) as PqrsDetalleAdmin,
    ),
    obtenerContextoNotificacion: vi.fn(async () => ({
      solicitanteNombre: 'Carlos Pérez (Cliente)',
      solicitanteEmail: 'carlos@ejemplo.com',
      servicioResumen: 'Lavado General • Placa: ABC123 (finalizado)',
    })),
  } as unknown as SupabasePqrsRepositorio;

  const mockNotificaciones = {
    notificarNuevaPqrsAlAdmin: vi.fn(async () => true),
    notificarActualizacionPqrsAlUsuario: vi.fn(async () => true),
  } as unknown as TwilioNotificationService;

  it('crear radica la PQRS y dispara la notificación asíncrona al administrador con datos legibles', async () => {
    const service = new PqrsService(mockRepo, mockNotificaciones);
    const dto = {
      tipo: 'reclamo' as const,
      asunto: 'Cobro duplicado',
      descripcion: 'Se cobró dos veces la tarifa.',
      servicio_id: 'serv-001',
    };

    const resultado = await service.crear('user-789', dto);

    expect(mockRepo.crear).toHaveBeenCalledWith('user-789', dto);
    expect(mockRepo.obtenerContextoNotificacion).toHaveBeenCalledWith('user-789', 'serv-001');

    await vi.waitFor(() => {
      expect(mockNotificaciones.notificarNuevaPqrsAlAdmin).toHaveBeenCalledWith({
        radicado: 3003,
        tipo: 'reclamo',
        asunto: 'Cobro duplicado',
        descripcion: 'Se cobró dos veces la tarifa.',
        solicitanteNombre: 'Carlos Pérez (Cliente)',
        solicitanteEmail: 'carlos@ejemplo.com',
        servicioResumen: 'Lavado General • Placa: ABC123 (finalizado)',
      });
    });

    expect(resultado).toEqual(mockPqrs);
  });

  it('listarPorUsuario delega al repositorio', async () => {
    const service = new PqrsService(mockRepo);
    const resultado = await service.listarPorUsuario('user-789');

    expect(mockRepo.listarPorUsuario).toHaveBeenCalledWith('user-789');
    expect(resultado).toEqual([mockPqrs]);
  });

  it('obtenerPorIdYUsuario delega al repositorio', async () => {
    const service = new PqrsService(mockRepo);
    const resultado = await service.obtenerPorIdYUsuario('33333333-3333-3333-3333-333333333333', 'user-789');

    expect(mockRepo.obtenerPorIdYUsuario).toHaveBeenCalledWith('33333333-3333-3333-3333-333333333333', 'user-789');
    expect(resultado).toEqual(mockPqrs);
  });

  it('adminListar y adminActualizar delegan correctamente y adminActualizar notifica al usuario', async () => {
    const service = new PqrsService(mockRepo, mockNotificaciones);
    await service.adminListar({ page: 1, limit: 10 });
    expect(mockRepo.adminListar).toHaveBeenCalledWith({ page: 1, limit: 10 });

    const actualizado = await service.adminActualizar('33333333-3333-3333-3333-333333333333', {
      estado: 'resuelto',
      respuesta_admin: 'Respuesta oficial',
    });
    expect(mockRepo.adminActualizar).toHaveBeenCalledWith('33333333-3333-3333-3333-333333333333', {
      estado: 'resuelto',
      respuesta_admin: 'Respuesta oficial',
    });
    expect(actualizado.estado).toBe('resuelto');

    expect(mockNotificaciones.notificarActualizacionPqrsAlUsuario).toHaveBeenCalledWith({
      radicado: 3003,
      tipo: 'reclamo',
      asunto: 'Cobro duplicado',
      estado: 'resuelto',
      respuestaAdmin: 'Respuesta oficial',
      destinatarioEmail: 'carlos@ejemplo.com',
      destinatarioNombre: 'Carlos Pérez',
    });
  });
});
