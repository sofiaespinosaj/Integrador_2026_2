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

  describe('HU10 – conductor asignado', () => {
    const payloadBase = {
      cliente: { nombre: 'Laura', email: 'laura@example.com' },
      conductor: { nombreCompleto: 'Carlos Pérez', calificacion: 4.8 },
      vehiculo: { placa: 'ABC123', marca: 'Mazda', linea: 'CX-5', color: 'Rojo' },
      servicio: {
        direccionRecogida: 'Calle 10 # 20-30',
        fecha: 'martes, 13 de octubre de 2026',
        hora: '3:30 p. m.',
        precioTotal: '$ 45.000',
      },
      lavadero: { nombre: 'Lavadero Central', direccion: 'Cra 7 # 45-10' },
    };

    it('genera la plantilla con todas las secciones requeridas', async () => {
      const { to, subject, html, text } = await service.generarPlantillaConductorAsignado(payloadBase);
      expect(to).toBe('laura@example.com');
      expect(subject).toContain('conductor');
      for (const valor of [
        'Carlos Pérez', '4.8', 'ABC123', 'Mazda CX-5', 'Rojo', 'Calle 10 # 20-30',
        '3:30 p. m.', 'Lavadero Central', 'Cra 7 # 45-10', '$ 45.000',
      ]) {
        expect(html).toContain(valor);
        expect(text).toContain(valor);
      }
    });

    it('no expone UUIDs, cédula ni datos sensibles', async () => {
      const { html, text } = await service.generarPlantillaConductorAsignado(payloadBase);
      const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
      expect(html).not.toMatch(uuid);
      expect(text).not.toMatch(uuid);
      expect(html.toLowerCase()).not.toMatch(/c[ée]dula|documento/);
    });

    it('escapa HTML de los datos dinámicos', async () => {
      const { html } = await service.generarPlantillaConductorAsignado({
        ...payloadBase,
        cliente: { nombre: '<script>x</script>', email: 'laura@example.com' },
      });
      expect(html).not.toContain('<script>');
      expect(html).toContain('&lt;script&gt;');
    });

    it('muestra texto alterno cuando no hay calificación ni lavadero', async () => {
      const { html } = await service.generarPlantillaConductorAsignado({
        ...payloadBase,
        conductor: { nombreCompleto: 'Carlos Pérez', calificacion: null },
        lavadero: null,
      });
      expect(html).toContain('sin calificaciones');
      expect(html).toContain('Por confirmar');
    });

    it('notificarClienteConductorAsignado envía el correo y omite si no hay email', async () => {
      const spySend = vi.spyOn(service as any, 'enviarEmail').mockResolvedValue(true);
      expect(await service.notificarClienteConductorAsignado(payloadBase)).toBe(true);
      expect(spySend).toHaveBeenCalledTimes(1);

      spySend.mockClear();
      const sinEmail = { ...payloadBase, cliente: { nombre: 'Laura', email: '' } };
      expect(await service.notificarClienteConductorAsignado(sinEmail)).toBe(false);
      expect(spySend).not.toHaveBeenCalled();
    });
  });
});
