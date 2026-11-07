import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TwilioNotificationService } from '../../verificaciones/twilio-notification.service.js';

export interface DatosNotificacionDevolucion {
  radicado: string;
  servicioId: string;
  clienteNombre: string;
  clienteCedula: string;
  clienteEmail: string;
  montoPagado: number;
  esCancelacionTardia: boolean;
  porcentajePenalizacion: number;
  montoPenalizacion: number;
  montoADevolver: number;
  banco: string;
  tipoCuenta: string;
  numeroCuentaMascara: string;
  motivoCancelacion?: string | null;
}

function escaparHtml(str: string | null | undefined): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

@Injectable()
export class NotificadorDevolucionAdminService {
  private readonly logger = new Logger(NotificadorDevolucionAdminService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly notificador: TwilioNotificationService,
  ) { }

  async notificarDevolucionRadicada(datos: DatosNotificacionDevolucion): Promise<void> {
    const adminEmail =
      this.config.get<string>('ADMIN_ALERT_EMAIL') ||
      this.config.get<string>('ADMIN_NOTIFICATION_EMAIL') ||
      this.config.get<string>('ADMIN_EMAIL') ||
      this.config.get<string>('SMTP_USER') ||
      'flashwashlavaautos@gmail.com';

    const motivoEscapado = escaparHtml(datos.motivoCancelacion) || 'No especificado';
    const radicadoEscapado = escaparHtml(datos.radicado);
    const clienteNombreEscapado = escaparHtml(datos.clienteNombre);
    const clienteCedulaEscapado = escaparHtml(datos.clienteCedula);
    const clienteEmailEscapado = escaparHtml(datos.clienteEmail);
    const bancoEscapado = escaparHtml(datos.banco);
    const tipoCuentaEscapado = escaparHtml(datos.tipoCuenta);
    const mascaraEscapada = escaparHtml(datos.numeroCuentaMascara);

    const subject = `Solicitud de Devolución Radicada - ${datos.radicado}`;
    const texto = `Se ha radicado una nueva solicitud de reembolso:
Radicado: ${datos.radicado}
Servicio ID: ${datos.servicioId}
Cliente: ${datos.clienteNombre} (${datos.clienteCedula})
Correo: ${datos.clienteEmail}
Monto Pagado: $${datos.montoPagado.toLocaleString('es-CO')}
Tipo de Cancelación: ${datos.esCancelacionTardia ? `Tardía (Penalización ${datos.porcentajePenalizacion}%)` : 'Anticipada (100% Reembolso)'}
Penalización: $${datos.montoPenalizacion.toLocaleString('es-CO')}
Monto a Devolver: $${datos.montoADevolver.toLocaleString('es-CO')}
Banco Destino: ${datos.banco} (${datos.tipoCuenta} - ${datos.numeroCuentaMascara})
Motivo: ${datos.motivoCancelacion || 'No especificado'}
`;

    const html = `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
        <h2 style="color: #0d1b2a; border-bottom: 2px solid #2563eb; padding-bottom: 8px;">Nueva Solicitud de Devolución</h2>
        <p>Se ha radicado una solicitud de devolución de dinero por cancelación de servicio pagado:</p>
        <table style="width: 100%; border-collapse: collapse; margin-top: 12px;">
          <tr><td style="padding: 6px; font-weight: bold; width: 40%;">Número de Radicado:</td><td style="padding: 6px; color: #2563eb; font-weight: bold;">${radicadoEscapado}</td></tr>
          <tr><td style="padding: 6px; font-weight: bold;">Servicio ID:</td><td style="padding: 6px;">${escaparHtml(datos.servicioId)}</td></tr>
          <tr><td style="padding: 6px; font-weight: bold;">Cliente:</td><td style="padding: 6px;">${clienteNombreEscapado} (Doc: ${clienteCedulaEscapado})</td></tr>
          <tr><td style="padding: 6px; font-weight: bold;">Correo Cliente:</td><td style="padding: 6px;">${clienteEmailEscapado}</td></tr>
          <tr><td style="padding: 6px; font-weight: bold;">Valor Abonado:</td><td style="padding: 6px;">$${datos.montoPagado.toLocaleString('es-CO')}</td></tr>
          <tr><td style="padding: 6px; font-weight: bold;">Tipo Cancelación:</td><td style="padding: 6px;">${datos.esCancelacionTardia ? `<span style="color: #b91c1c;">Tardía (${datos.porcentajePenalizacion}%)</span>` : '<span style="color: #15803d;">Anticipada (100%)</span>'}</td></tr>
          <tr><td style="padding: 6px; font-weight: bold;">Penalización:</td><td style="padding: 6px;">$${datos.montoPenalizacion.toLocaleString('es-CO')}</td></tr>
          <tr style="background-color: #f1f5f9;"><td style="padding: 8px; font-weight: bold; font-size: 16px;">Monto a Devolver:</td><td style="padding: 8px; font-weight: bold; font-size: 16px; color: #16a34a;">$${datos.montoADevolver.toLocaleString('es-CO')}</td></tr>
          <tr><td style="padding: 6px; font-weight: bold;">Entidad Bancaria:</td><td style="padding: 6px;">${bancoEscapado} - ${tipoCuentaEscapado} (${mascaraEscapada})</td></tr>
          <tr><td style="padding: 6px; font-weight: bold;">Motivo Cliente:</td><td style="padding: 6px;">${motivoEscapado}</td></tr>
        </table>
        <p style="margin-top: 20px; font-size: 13px; color: #64748b;">
          Gestiona esta devolución desde el panel web de administración (HU41) dentro del plazo estimado de 15 días hábiles.
        </p>
      </div>
    `;

    const fromEmail =
      this.config.get<string>('TWILIO_FROM_EMAIL') ||
      this.config.get<string>('SMTP_USER') ||
      'flashwashlavaautos@gmail.com';

    try {
      await this.notificador.enviarEmail({
        from: fromEmail,
        to: adminEmail,
        subject,
        text: texto,
        html,
      });
      this.logger.log(`Aviso de devolución ${datos.radicado} enviado exitosamente al administrador (${adminEmail})`);
    } catch (err) {
      this.logger.warn(`No se pudo enviar correo de notificación al administrador: ${(err as Error).message}`);
    }
  }
}
