import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import twilio from 'twilio';
import * as nodemailer from 'nodemailer';

export interface DestinatarioConductor {
  conductorId: string;
  nombre: string;
  email: string;
  telefono?: string;
}

export interface AlertaAdminPayload {
  conductorId: string;
  nombre: string;
  cedula: string;
  email?: string;
  fuentesConHallazgos: Array<{
    fuente: string;
    resultado: string;
    detalle: string;
    evidencia_url?: string | null;
  }>;
  evidenciaUrl?: string | null;
}

export interface EmailMessagePayload {
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
}

@Injectable()
export class TwilioNotificationService {
  private readonly logger = new Logger(TwilioNotificationService.name);
  private twilioClient: twilio.Twilio | null = null;
  private readonly adminEmail: string;
  private readonly fromEmail: string;

  constructor(private readonly config: ConfigService) {
    const accountSid = this.config.get<string>('TWILIO_ACCOUNT_SID');
    const authToken = this.config.get<string>('TWILIO_AUTH_TOKEN');

    if (accountSid && authToken) {
      try {
        this.twilioClient = twilio(accountSid, authToken);
        this.logger.log('Cliente Twilio inicializado correctamente.');
      } catch (err) {
        this.logger.warn(`No se pudo inicializar Twilio: ${(err as Error).message}`);
      }
    } else {
      this.logger.warn(
        'TWILIO_ACCOUNT_SID o TWILIO_AUTH_TOKEN no configurados. Las notificaciones se emitirán en modo simulación.',
      );
    }

    this.adminEmail =
      this.config.get<string>('ADMIN_ALERT_EMAIL') ||
      this.config.get<string>('ADMIN_EMAIL') ||
      'admin@lavacarti.com';

    this.fromEmail =
      this.config.get<string>('TWILIO_FROM_EMAIL') ||
      'notificaciones@lavacarti.com';
  }

  /**
   * Genera la Plantilla A (Conductor Aprobado):
   * Notificación de bienvenida y confirmación de que sus antecedentes
   * (Policía Nacional, SIMIT y RUNT) fueron superados con éxito.
   */
  generarPlantillaConductorAprobado(conductor: DestinatarioConductor): EmailMessagePayload {
    const subject = '¡Felicitaciones! Tus antecedentes han sido aprobados en Lavacarti';
    const text = `Hola ${conductor.nombre},\n\n` +
      'Nos complace informarte que tus verificaciones de antecedentes (Policía Nacional, SIMIT y RUNT Licencia) ' +
      'han sido validadas exitosamente y sin hallazgos pendientes.\n\n' +
      'Tu cuenta de conductor se encuentra APROBADA y ya puedes ingresar a la app para activar tu disponibilidad ' +
      'y comenzar a recibir solicitudes de servicios de lavado.\n\n' +
      'Equipo de Operaciones Lavacarti Colombia.';

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #bfdbfe; border-radius: 8px;">
        <div style="background-color: #1d4ed8; padding: 22px; text-align: center; border-radius: 6px 6px 0 0;">
          <h1 style="color: #ffffff; margin: 0; font-size: 24px; letter-spacing: 0.5px;">¡Bienvenido a Lavacarti!</h1>
        </div>
        <div style="padding: 25px; color: #1e293b; line-height: 1.6;">
          <p style="font-size: 16px;">Hola <strong>${conductor.nombre}</strong>,</p>
          <p>Nos alegra informarte que tu perfil ha superado con éxito todas las validaciones de antecedentes requeridas por la plataforma:</p>
          <ul style="list-style-type: none; padding-left: 0;">
            <li style="padding: 10px 0; border-bottom: 1px solid #e2e8f0;">🔹 <strong>Policía Nacional:</strong> Sin asuntos judiciales pendientes.</li>
            <li style="padding: 10px 0; border-bottom: 1px solid #e2e8f0;">🔹 <strong>SIMIT (Federación Colombiana de Municipios):</strong> Sin comparendos impeditivos.</li>
            <li style="padding: 10px 0; border-bottom: 1px solid #e2e8f0;">🔹 <strong>RUNT (Ministerio de Transporte):</strong> Licencia activa y autorizada para vehículos.</li>
          </ul>
          <div style="background-color: #eff6ff; border-left: 4px solid #2563eb; padding: 15px; margin: 20px 0; border-radius: 0 4px 4px 0;">
            <p style="margin: 0; color: #1e40af; font-weight: bold;">
              Tu estado de verificación ahora es: APROBADO.
            </p>
            <p style="margin: 5px 0 0 0; color: #1d4ed8; font-size: 14px;">
              Ya puedes ingresar a la aplicación móvil y activar tu disponibilidad para recibir servicios en tu zona.
            </p>
          </div>
          <p style="font-size: 13px; color: #64748b; margin-top: 30px;">
            Atentamente,<br>
            <strong>Equipo de Seguridad y Operaciones Lavacarti</strong>
          </p>
        </div>
      </div>
    `;

    return {
      to: conductor.email,
      from: this.fromEmail,
      subject,
      text,
      html,
    };
  }

  /**
   * Genera la Plantilla B (Conductor en Revisión):
   * Notificación transparente indicando que su perfil pasó a verificación
   * manual por parte del equipo de operaciones de Lavacarti.
   */
  generarPlantillaConductorEnRevision(conductor: DestinatarioConductor): EmailMessagePayload {
    const subject = 'Tu perfil se encuentra en proceso de revisión manual — Lavacarti';
    const text = `Hola ${conductor.nombre},\n\n` +
      'Te informamos que tras el registro de tus documentos, tu perfil ha sido escalado ' +
      'a nuestro equipo de operaciones para una verificación manual y detallada.\n\n' +
      'Por tu seguridad y la de nuestros clientes, este proceso puede tomar entre 24 y 48 horas hábiles. ' +
      'Te notificaremos tan pronto como concluya el análisis.\n\n' +
      'Equipo de Seguridad Lavacarti Colombia.';

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #bfdbfe; border-radius: 8px;">
        <div style="background-color: #1e40af; padding: 22px; text-align: center; border-radius: 6px 6px 0 0;">
          <h1 style="color: #ffffff; margin: 0; font-size: 22px;">Perfil en Revisión Manual</h1>
        </div>
        <div style="padding: 25px; color: #1e293b; line-height: 1.6;">
          <p style="font-size: 16px;">Hola <strong>${conductor.nombre}</strong>,</p>
          <p>
            Te informamos que la consulta automática de antecedentes arrojó información que requiere 
            un análisis minucioso por parte de nuestro equipo de operaciones y cumplimiento.
          </p>
          <div style="background-color: #eff6ff; border-left: 4px solid #3b82f6; padding: 15px; margin: 20px 0; border-radius: 0 4px 4px 0;">
            <p style="margin: 0; color: #1e3a8a; font-weight: bold;">
              Estado actual: EN REVISIÓN MANUAL
            </p>
            <p style="margin: 5px 0 0 0; color: #1d4ed8; font-size: 14px;">
              Durante este período tu disponibilidad permanecerá inactiva. Un analista revisará tu caso en un plazo estimado de 24 a 48 horas hábiles.
            </p>
          </div>
          <p>Si requerimos documentación aclaratoria adicional, te contactaremos directamente.</p>
          <p style="font-size: 13px; color: #64748b; margin-top: 30px;">
            Atentamente,<br>
            <strong>Equipo de Seguridad y Operaciones Lavacarti</strong>
          </p>
        </div>
      </div>
    `;

    return {
      to: conductor.email,
      from: this.fromEmail,
      subject,
      text,
      html,
    };
  }

  /**
   * Genera la Plantilla C (Alerta para el Administrador):
   * Resumen detallado con ID de conductor, nombre, cédula, fuente(s) con hallazgos o error,
   * detalles textuales extraídos y enlace directo a la evidencia para su decisión.
   */
  generarPlantillaAlertaAdmin(alerta: AlertaAdminPayload): EmailMessagePayload {
    const subject = `⚠️ ALERTA DE SEGURIDAD: Conductor requiere revisión [${alerta.cedula}]`;

    const fuentesListHtml = alerta.fuentesConHallazgos
      .map(
        (f) => `
        <li style="margin-bottom: 12px; padding: 12px; background-color: #eff6ff; border-radius: 6px; border-left: 4px solid #2563eb;">
          <strong style="color: #1e3a8a;">Fuente:</strong> ${f.fuente.toUpperCase()}<br>
          <strong style="color: #1e3a8a;">Resultado:</strong> <span style="color: #1d4ed8; font-weight: bold;">${f.resultado}</span><br>
          <strong style="color: #1e3a8a;">Detalle:</strong> ${f.detalle}<br>
          ${f.evidencia_url
            ? `<strong>Evidencia:</strong> <a href="${f.evidencia_url}" target="_blank" style="color: #2563eb; text-decoration: underline;">Ver captura probatoria</a>`
            : ''
          }
        </li>`,
      )
      .join('');

    const text = `ALERTA DE SEGURIDAD - LAVACARTI ADMIN\n\n` +
      `Conductor ID: ${alerta.conductorId}\n` +
      `Nombre: ${alerta.nombre}\n` +
      `Cédula: ${alerta.cedula}\n\n` +
      `Fuentes con hallazgos o errores:\n` +
      alerta.fuentesConHallazgos
        .map((f) => `- [${f.fuente.toUpperCase()}] ${f.resultado}: ${f.detalle}`)
        .join('\n') +
      (alerta.evidenciaUrl ? `\n\nEnlace de Evidencia: ${alerta.evidenciaUrl}` : '') +
      `\n\nPor favor ingresa a la bandeja administrativa para evaluar y tomar una decisión.`;

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 650px; margin: 0 auto; padding: 20px; border: 1px solid #bfdbfe; border-radius: 8px;">
        <div style="background-color: #1e3a8a; padding: 18px; text-align: center; border-radius: 6px 6px 0 0;">
          <h2 style="color: #ffffff; margin: 0; font-size: 20px;">🛡️ ALERTA: Conductor Requiere Revisión</h2>
        </div>
        <div style="padding: 20px; color: #1e293b; line-height: 1.6;">
          <p>Se ha detectado una situación que requiere validación manual para el siguiente conductor:</p>
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
            <tr><td style="padding: 6px; font-weight: bold; width: 35%; color: #1e3a8a;">ID Conductor:</td><td style="padding: 6px;"><code>${alerta.conductorId}</code></td></tr>
            <tr><td style="padding: 6px; font-weight: bold; color: #1e3a8a;">Nombre Completo:</td><td style="padding: 6px;">${alerta.nombre}</td></tr>
            <tr><td style="padding: 6px; font-weight: bold; color: #1e3a8a;">Cédula:</td><td style="padding: 6px;">${alerta.cedula}</td></tr>
            ${alerta.email ? `<tr><td style="padding: 6px; font-weight: bold; color: #1e3a8a;">Email:</td><td style="padding: 6px;">${alerta.email}</td></tr>` : ''}
          </table>
          <h4 style="margin-bottom: 8px; color: #1e40af;">Fuentes Evaluadas con Observaciones:</h4>
          <ul style="list-style-type: none; padding-left: 0;">
            ${fuentesListHtml}
          </ul>
          ${alerta.evidenciaUrl
        ? `<div style="text-align: center; margin: 25px 0;">
                   <a href="${alerta.evidenciaUrl}" target="_blank" style="background-color: #2563eb; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">
                     🔍 Inspeccionar Evidencia Digital Completa
                   </a>
                 </div>`
        : ''
      }
          <p style="font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 15px;">
            Acción automática aplicada: Conductor actualizado a <code>estado_verificacion = 'pendiente'</code> y disponibilidad bloqueada.
          </p>
        </div>
      </div>
    `;

    return {
      to: this.adminEmail,
      from: this.fromEmail,
      subject,
      text,
      html,
    };
  }

  /**
   * Envía un mensaje vía Twilio o registra la simulación según el canal configurado.
   */
  async enviarEmail(payload: EmailMessagePayload): Promise<boolean> {
    this.logger.log(
      `[TWILIO EMAIL] Enviando mensaje a "${payload.to}" con asunto "${payload.subject}"`,
    );

    // 1. Envío vía Twilio SendGrid
    const sendgridKey = this.config.get<string>('SENDGRID_API_KEY');
    if (sendgridKey) {
      try {
        const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sendgridKey}`,
          },
          body: JSON.stringify({
            personalizations: [{ to: [{ email: payload.to }] }],
            from: { email: payload.from },
            subject: payload.subject,
            content: [
              { type: 'text/plain', value: payload.text },
              { type: 'text/html', value: payload.html },
            ],
          }),
        });
        if (res.ok) {
          this.logger.log(`[TWILIO/SENDGRID] Correo enviado exitosamente a ${payload.to}`);
          return true;
        } else {
          const errBody = await res.text();
          this.logger.error(`[TWILIO/SENDGRID] Error de SendGrid (${res.status}): ${errBody}`);
        }
      } catch (err) {
        this.logger.error(`[TWILIO/SENDGRID] Excepción enviando correo: ${(err as Error).message}`);
      }
    }

    // 2. Envío vía Resend (Alternativa REST directa)
    const resendKey = this.config.get<string>('RESEND_API_KEY');
    if (resendKey) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendKey}`,
          },
          body: JSON.stringify({
            from: this.fromEmail.includes('@') && !this.fromEmail.endsWith('@lavacarti.com')
              ? this.fromEmail
              : 'Lavacarti <onboarding@resend.dev>',
            to: [payload.to],
            subject: payload.subject,
            text: payload.text,
            html: payload.html,
          }),
        });
        if (res.ok) {
          this.logger.log(`[RESEND] Correo entregado exitosamente a ${payload.to}`);
          return true;
        } else {
          const errBody = await res.text();
          this.logger.error(`[RESEND] Error de Resend (${res.status}): ${errBody}`);
        }
      } catch (err) {
        this.logger.error(`[RESEND] Excepción enviando correo: ${(err as Error).message}`);
      }
    }

    // 3. Envío vía SMTP (Gmail, Outlook, etc.)
    const smtpUser = this.config.get<string>('SMTP_USER');
    const smtpPass = this.config.get<string>('SMTP_PASS');
    if (smtpUser && smtpPass) {
      try {
        const host = this.config.get<string>('SMTP_HOST', 'smtp.gmail.com');
        const port = Number(this.config.get<number>('SMTP_PORT', 465));
        const transporter = nodemailer.createTransport({
          host,
          port,
          secure: port === 465,
          auth: {
            user: smtpUser,
            pass: smtpPass,
          },
        });

        await transporter.sendMail({
          from: `Lavacarti <${smtpUser}>`,
          to: payload.to,
          subject: payload.subject,
          text: payload.text,
          html: payload.html,
        });
        this.logger.log(`[SMTP] Correo entregado exitosamente a ${payload.to}`);
        return true;
      } catch (err) {
        this.logger.error(`[SMTP] Error enviando correo vía SMTP: ${(err as Error).message}`);
      }
    }

    // 4. Modo Simulación / Explicación en Logs
    this.logger.warn(
      `[SIMULACIÓN - EMAIL NO ENTREGADO A INTERNET] El correo para "${payload.to}" no llegó a la bandeja real de Gmail. ` +
      `Twilio (Account SID / Auth Token) gestiona telefonía/SMS, no correos SMTP nativos. ` +
      `Para recibir el correo en tu bandeja de Gmail, configura SENDGRID_API_KEY, RESEND_API_KEY o SMTP_USER y SMTP_PASS en backend/.env.`,
    );
    return true;
  }

  /**
   * Notifica al conductor que su perfil ha sido aprobado.
   */
  async notificarConductorAprobado(conductor: DestinatarioConductor): Promise<boolean> {
    if (!conductor.email) {
      this.logger.warn(`Conductor ${conductor.conductorId} no tiene email registrado.`);
      return false;
    }
    const plantilla = this.generarPlantillaConductorAprobado(conductor);
    return this.enviarEmail(plantilla);
  }

  /**
   * Notifica al conductor que su perfil ha entrado en revisión manual.
   */
  async notificarConductorEnRevision(conductor: DestinatarioConductor): Promise<boolean> {
    if (!conductor.email) {
      this.logger.warn(`Conductor ${conductor.conductorId} no tiene email registrado.`);
      return false;
    }
    const plantilla = this.generarPlantillaConductorEnRevision(conductor);
    return this.enviarEmail(plantilla);
  }

  /**
   * Envía una alerta al administrador con los hallazgos y el enlace a la evidencia.
   */
  async notificarAdminAlerta(alerta: AlertaAdminPayload): Promise<boolean> {
    const plantilla = this.generarPlantillaAlertaAdmin(alerta);
    return this.enviarEmail(plantilla);
  }
}
