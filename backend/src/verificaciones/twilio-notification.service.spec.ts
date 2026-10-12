import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { TwilioNotificationService } from './twilio-notification.service.js';

describe('TwilioNotificationService', () => {
  let service: TwilioNotificationService;
  let mockConfig: Partial<ConfigService>;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string, defaultValue?: any) => {
        if (key === 'TWILIO_ACCOUNT_SID') return 'ACtestaccount123';
        if (key === 'TWILIO_AUTH_TOKEN') return 'testtoken123';
        if (key === 'SENDGRID_API_KEY') return 'SG.test12345';
        if (key === 'NOTIFICATION_FROM_EMAIL') return 'notificaciones@lavacarti.com';
        if (key === 'ADMIN_ALERT_EMAIL') return 'seguridad@lavacarti.com';
        return defaultValue;
      }),
    };

    service = new TwilioNotificationService(mockConfig as ConfigService);
  });

  it('debe notificar al conductor sobre la aprobación de antecedentes', async () => {
    const spySend = vi.spyOn(service as any, 'enviarEmail').mockResolvedValue(true);

    const ok = await service.notificarConductorAprobado({
      conductorId: 'cond-123',
      nombre: 'Carlos Pérez',
      email: 'carlos@example.com',
    });

    expect(ok).toBe(true);
    expect(spySend).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'carlos@example.com',
        subject: expect.stringContaining('¡Felicitaciones!'),
        html: expect.stringContaining('Carlos Pérez'),
      }),
    );
  });

  it('debe notificar al conductor cuando su verificación entra en revisión', async () => {
    const spySend = vi.spyOn(service as any, 'enviarEmail').mockResolvedValue(true);

    const ok = await service.notificarConductorEnRevision({
      conductorId: 'cond-123',
      nombre: 'Carlos Pérez',
      email: 'carlos@example.com',
    });

    expect(ok).toBe(true);
    expect(spySend).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'carlos@example.com',
        subject: expect.stringContaining('revisión manual'),
        html: expect.stringContaining('Carlos Pérez'),
      }),
    );
  });

  it('debe despachar alerta de seguridad al administrador ante hallazgos', async () => {
    const spySend = vi.spyOn(service as any, 'enviarEmail').mockResolvedValue(true);

    const ok = await service.notificarAdminAlerta({
      conductorId: 'cond-123',
      nombre: 'Carlos Pérez',
      cedula: '1053860546',
      email: 'carlos@example.com',
      fuentesConHallazgos: [
        {
          fuente: 'policia',
          resultado: 'con_hallazgos',
          detalle: 'Registra antecedentes judiciales activos',
        },
      ],
      evidenciaUrl: 'https://supabase.co/storage/evidencia.png',
    });

    expect(ok).toBe(true);
    expect(spySend).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'seguridad@lavacarti.com',
        subject: expect.stringContaining('ALERTA DE SEGURIDAD'),
        html: expect.stringContaining('1053860546'),
      }),
    );
  });
});
