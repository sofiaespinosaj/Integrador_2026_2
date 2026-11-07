import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificadorDevolucionAdminService } from './notificador-devolucion-admin.service.js';
import type { ConfigService } from '@nestjs/config';
import type { TwilioNotificationService } from '../../verificaciones/twilio-notification.service.js';

describe('NotificadorDevolucionAdminService (HU42)', () => {
  let service: NotificadorDevolucionAdminService;
  let mockConfig: ConfigService;
  let mockTwilio: TwilioNotificationService;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string) => {
        if (key === 'ADMIN_ALERT_EMAIL') return 'admin@lavacarti.com';
        if (key === 'TWILIO_FROM_EMAIL') return 'sistema@lavacarti.com';
        return null;
      }),
    } as any;

    mockTwilio = {
      enviarEmail: vi.fn().mockResolvedValue({ id: 'msg-1' }),
    } as any;

    service = new NotificadorDevolucionAdminService(mockConfig, mockTwilio);
  });

  it('envía correo al administrador con los detalles formateados', async () => {
    await service.notificarDevolucionRadicada({
      radicado: 'DEV-20261106-00001',
      servicioId: 'srv-123',
      clienteNombre: 'Carlos Gomez',
      clienteCedula: '12345678',
      clienteEmail: 'carlos@test.com',
      montoPagado: 50000,
      esCancelacionTardia: false,
      porcentajePenalizacion: 0,
      montoPenalizacion: 0,
      montoADevolver: 50000,
      banco: 'Bancolombia',
      tipoCuenta: 'Ahorros',
      numeroCuentaMascara: '****5678',
      motivoCancelacion: 'Cambio de planes',
    });

    expect(mockTwilio.enviarEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'admin@lavacarti.com',
        subject: expect.stringContaining('DEV-20261106-00001'),
        html: expect.stringContaining('Carlos Gomez'),
      }),
    );
  });

  it('H-02 (Seguridad): escapa caracteres HTML en el motivo y campos del cliente para prevenir HTML Injection', async () => {
    await service.notificarDevolucionRadicada({
      radicado: 'DEV-20261106-00002',
      servicioId: 'srv-456',
      clienteNombre: '<script>alert("xss")</script> Pedro',
      clienteCedula: '87654321',
      clienteEmail: 'pedro@test.com',
      montoPagado: 40000,
      esCancelacionTardia: true,
      porcentajePenalizacion: 15,
      montoPenalizacion: 6000,
      montoADevolver: 34000,
      banco: 'Nequi',
      tipoCuenta: 'Deposito_Bajo_Monto',
      numeroCuentaMascara: '****1234',
      motivoCancelacion: '<a href="http://malicious.com">Click aquí</a> & "oferta"',
    });

    const callArgs = vi.mocked(mockTwilio.enviarEmail).mock.calls[0][0];
    // No debe contener las etiquetas HTML crudas
    expect(callArgs.html).not.toContain('<script>alert("xss")</script>');
    expect(callArgs.html).not.toContain('<a href="http://malicious.com">');
    // Debe contener las versiones escapadas
    expect(callArgs.html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(callArgs.html).toContain('&lt;a href=&quot;http://malicious.com&quot;&gt;Click aquí&lt;/a&gt; &amp; &quot;oferta&quot;');
  });
});

