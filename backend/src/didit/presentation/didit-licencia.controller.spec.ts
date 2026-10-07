import { describe, expect, it, vi, beforeEach } from 'vitest';
import { DiditLicenciaController } from './didit-licencia.controller.js';
import type { DiditLicenciaService } from '../application/didit-licencia.service.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

describe('DiditLicenciaController', () => {
  let controller: DiditLicenciaController;
  let mockService: Partial<DiditLicenciaService>;

  const mockUser: AuthUser = {
    id: 'user-123',
    email: 'driver@test.com',
    role: 'conductor',
  };

  beforeEach(() => {
    mockService = {
      iniciarSesionLicencia: vi.fn().mockResolvedValue({
        session_id: 'sess-abc',
        url: 'https://verify.didit.me/u/test?session_id=sess-abc',
      }),
      procesarResultadoLicencia: vi.fn().mockResolvedValue({
        session_id: 'sess-abc',
        resultado: 'aprobado',
        mensaje: 'Licencia aprobada',
      }),
      procesarWebhookDidit: vi.fn().mockResolvedValue({
        received: true,
      }),
    };

    controller = new DiditLicenciaController(mockService as DiditLicenciaService);
  });

  it('debe delegar createSession al servicio con el usuario actual', async () => {
    const res = await controller.createSession(mockUser);
    expect(res.session_id).toBe('sess-abc');
    expect(mockService.iniciarSesionLicencia).toHaveBeenCalledWith(mockUser);
  });

  it('debe delegar verifyStatus al servicio con el session_id recibido', async () => {
    const res = await controller.verifyStatus(mockUser, { session_id: 'sess-abc' });
    expect(res.resultado).toBe('aprobado');
    expect(mockService.procesarResultadoLicencia).toHaveBeenCalledWith(mockUser, 'sess-abc');
  });

  it('debe delegar webhook al servicio con el payload y headers de seguridad', async () => {
    const payload = { session_id: 'sess-abc', vendor_data: 'user-123' };
    const res = await controller.webhook(payload, 'sig-123', 'secret-abc');
    expect(res.received).toBe(true);
    expect(mockService.procesarWebhookDidit).toHaveBeenCalledWith(payload, 'sig-123', 'secret-abc');
  });

  it('debe delegar cambiarDisponibilidad al servicio con el estado en_linea', async () => {
    (mockService as any).actualizarDisponibilidad = vi.fn().mockResolvedValue({
      success: true,
      estado_disponibilidad: 'disponible',
    });
    const res = await controller.cambiarDisponibilidad(mockUser, { en_linea: true });
    expect(res.success).toBe(true);
    expect((mockService as any).actualizarDisponibilidad).toHaveBeenCalledWith(mockUser, true);
  });
});
