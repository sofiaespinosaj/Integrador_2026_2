import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { AdministradorGuard } from './administrador.guard.js';
import type { AdminDashboardService } from '../application/admin-dashboard.service.js';
import { contextoDe } from '../../../test/guard-context.js';

class ControladorPrueba {
  ruta() {}
}

const mockServicio = (esAdmin: (userId: string) => Promise<boolean>): AdminDashboardService =>
  ({
    esAdministrador: vi.fn(esAdmin),
  }) as unknown as AdminDashboardService;

const crearContexto = (user: { id: string; email: string; role: string | null }) =>
  contextoDe(ControladorPrueba, 'ruta', { user });

describe('AdministradorGuard', () => {
  it('permite el acceso si user.role es admin sin consultar el servicio', async () => {
    const servicio = mockServicio(async () => false);
    const guard = new AdministradorGuard(servicio);
    const ctx = crearContexto({ id: 'u1', email: 'admin@lavacarti.com', role: 'admin' });

    const resultado = await guard.canActivate(ctx);
    expect(resultado).toBe(true);
    expect(servicio.esAdministrador).not.toHaveBeenCalled();
  });

  it('permite el acceso si el usuario está en la tabla de administradores aunque su rol en JWT no sea admin', async () => {
    const servicio = mockServicio(async (id) => id === 'u2');
    const guard = new AdministradorGuard(servicio);
    const ctx = crearContexto({ id: 'u2', email: 'supervisor@lavacarti.com', role: null });

    const resultado = await guard.canActivate(ctx);
    expect(resultado).toBe(true);
    expect(servicio.esAdministrador).toHaveBeenCalledWith('u2');
  });

  it('lanza ForbiddenException si el usuario no es admin ni está en la tabla administradores', async () => {
    const servicio = mockServicio(async () => false);
    const guard = new AdministradorGuard(servicio);
    const ctx = crearContexto({ id: 'u3', email: 'cliente@lavacarti.com', role: 'cliente' });

    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    await expect(guard.canActivate(ctx)).rejects.toThrow('No tienes permiso para esta acción');
    expect(servicio.esAdministrador).toHaveBeenCalledWith('u3');
  });

  it('lanza ServiceUnavailableException (503) si falla la verificación en la base de datos (falla cerrado)', async () => {
    const servicio = mockServicio(async () => {
      throw new Error('Conexión perdida con la base de datos');
    });
    const guard = new AdministradorGuard(servicio);
    const ctx = crearContexto({ id: 'u4', email: 'usuario@lavacarti.com', role: null });

    await expect(guard.canActivate(ctx)).rejects.toThrow(ServiceUnavailableException);
    await expect(guard.canActivate(ctx)).rejects.toThrow('No se pudo verificar tu acceso. Intenta de nuevo');
  });
});
