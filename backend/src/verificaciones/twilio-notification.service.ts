import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import twilio from 'twilio';
import * as nodemailer from 'nodemailer';
import mjml2html from 'mjml';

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

/**
 * HU10 – Datos del correo de confirmación al cliente cuando un conductor acepta el servicio.
 * Privacidad por diseño: el tipo NO admite cédula, dirección personal del conductor ni UUIDs internos.
 */
export interface NotificacionConductorAsignadoPayload {
  cliente: {
    nombre: string;
    email: string;
  };
  conductor: {
    nombreCompleto: string;
    calificacion: number | null;
  };
  vehiculo: {
    placa: string;
    marca: string | null;
    linea: string | null;
    color: string | null;
  };
  servicio: {
    direccionRecogida: string;
    /** Fecha legible, ya formateada en hora de Colombia. */
    fecha: string;
    /** Hora legible, ya formateada en hora de Colombia. */
    hora: string;
    /** Precio formateado en COP (ej. "$ 45.000"). */
    precioTotal: string;
  };
  lavadero: {
    nombre: string;
    direccion: string | null;
  } | null;
}

export interface NotificacionNuevaPqrsPayload {
  radicado: number;
  tipo: string;
  asunto: string;
  descripcion: string;
  solicitanteNombre: string;
  solicitanteEmail?: string;
  servicioResumen?: string | null;
}

// HU30 & HU39 Payloads
export interface NotificacionRecordatorioLavadoPayload {
  destinatarioEmail: string;
  destinatarioNombre: string;
  diasDesdeUltimoLavado: number;
  pronosticoClima: string;
}

export interface NotificacionActualizacionPqrsPayload {
  radicado: number;
  tipo: string;
  asunto: string;
  estado: string;
  respuestaAdmin?: string | null;
  destinatarioEmail: string;
  destinatarioNombre: string;
}

/** Escapa caracteres HTML para evitar inyección en la plantilla. */
function escaparHtml(valor: string | number | null | undefined): string {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
   * HU10 – Plantilla de confirmación al cliente: conductor asignado.
   * Compila marcado responsivo MJML a HTML compatible con los clientes de correo (Gmail, Outlook, Apple Mail).
   */
  async generarPlantillaConductorAsignado(p: NotificacionConductorAsignadoPayload): Promise<EmailMessagePayload> {
    const subject = '¡Tu conductor Lavacarti ha sido asignado!';
    const vehiculoTexto = [p.vehiculo.marca, p.vehiculo.linea].filter(Boolean).join(' ') || 'Vehículo';
    const calificacionTexto =
      p.conductor.calificacion !== null && Number.isFinite(p.conductor.calificacion)
        ? `⭐ ${p.conductor.calificacion.toFixed(1)} / 5.0`
        : 'Conductor nuevo · sin calificaciones aún';
    const lavaderoNombre = p.lavadero?.nombre ?? 'Por confirmar';
    const lavaderoDireccion = p.lavadero?.direccion ?? '';

    const text =
      `Hola ${p.cliente.nombre},\n\n` +
      `¡Buenas noticias! Un conductor aceptó tu servicio de lavado.\n\n` +
      `CONDUCTOR\n- Nombre: ${p.conductor.nombreCompleto}\n- Calificación: ${calificacionTexto}\n\n` +
      `TU VEHÍCULO\n- Placa: ${p.vehiculo.placa}\n- ${vehiculoTexto}${p.vehiculo.color ? ` · ${p.vehiculo.color}` : ''}\n\n` +
      `RECOGIDA\n- Fecha: ${p.servicio.fecha}\n- Hora: ${p.servicio.hora}\n- Dirección: ${p.servicio.direccionRecogida}\n\n` +
      `LAVADERO ASIGNADO\n- ${lavaderoNombre}${lavaderoDireccion ? ` (${lavaderoDireccion})` : ''}\n\n` +
      `RESUMEN DEL PAGO\n- Total del servicio: ${p.servicio.precioTotal}\n\n` +
      `Puedes seguir el estado de tu servicio en tiempo real desde la app.\n\nEquipo Lavacarti Colombia.`;

    const e = escaparHtml;

    const mjmlString = `
      <mjml>
        <mj-head>
          <mj-title>${subject}</mj-title>
          <mj-font name="Roboto" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&amp;display=swap" />
          <mj-attributes>
            <mj-all font-family="Roboto, Arial, Helvetica, sans-serif" />
            <mj-text font-size="14px" color="#1e293b" line-height="1.5" />
          </mj-attributes>
        </mj-head>
        <mj-body background-color="#eef2ff">
          <mj-section background-color="#1d4ed8" padding="28px 24px" border-radius="12px 12px 0 0">
            <mj-column>
              <mj-text align="center" color="#ffffff" font-size="22px" font-weight="700">¡Tu conductor va en camino!</mj-text>
              <mj-text align="center" color="#dbeafe" font-size="14px" padding-top="6px">Tu servicio de lavado fue aceptado</mj-text>
            </mj-column>
          </mj-section>

          <mj-section background-color="#ffffff" padding="24px 24px 12px 24px">
            <mj-column>
              <mj-text font-size="15px">Hola <strong>${e(p.cliente.nombre)}</strong>,</mj-text>
              <mj-text font-size="15px" padding-top="8px">Un conductor verificado aceptó tu solicitud. Este es el resumen de tu servicio:</mj-text>
            </mj-column>
          </mj-section>

          <!-- Información del conductor -->
          <mj-section background-color="#ffffff" padding="0 24px 14px 24px">
            <mj-column background-color="#f8fafc" border="1px solid #e2e8f0" border-radius="10px" padding="16px 18px">
              <mj-text font-size="12px" font-weight="700" letter-spacing="1px" text-transform="uppercase" color="#2563eb" padding-bottom="8px">
                Información del conductor
              </mj-text>
              <mj-text font-size="16px" font-weight="700" color="#0f172a">
                🧑‍✈️ ${e(p.conductor.nombreCompleto)}
              </mj-text>
              <mj-text font-size="13px" color="#475569" padding-top="4px">
                ${e(calificacionTexto)}
              </mj-text>
            </mj-column>
          </mj-section>

          <!-- Tu vehículo -->
          <mj-section background-color="#ffffff" padding="0 24px 14px 24px">
            <mj-column background-color="#f8fafc" border="1px solid #e2e8f0" border-radius="10px" padding="16px 18px">
              <mj-text font-size="12px" font-weight="700" letter-spacing="1px" text-transform="uppercase" color="#2563eb" padding-bottom="10px">
                Tu vehículo
              </mj-text>
              <mj-text padding-bottom="8px">
                <span style="display: inline-block; padding: 6px 14px; background-color: #facc15; color: #111827; border: 2px solid #111827; border-radius: 6px; font-weight: bold; font-size: 16px; letter-spacing: 2px;">${e(p.vehiculo.placa)}</span>
              </mj-text>
              <mj-text padding-top="4px">
                <span style="color: #64748b;">Vehículo:</span> <strong>${e(vehiculoTexto)}</strong>
              </mj-text>
              ${p.vehiculo.color ? `<mj-text padding-top="4px"><span style="color: #64748b;">Color:</span> <strong>${e(p.vehiculo.color)}</strong></mj-text>` : ''}
            </mj-column>
          </mj-section>

          <!-- Detalles de la recogida -->
          <mj-section background-color="#ffffff" padding="0 24px 14px 24px">
            <mj-column background-color="#f8fafc" border="1px solid #e2e8f0" border-radius="10px" padding="16px 18px">
              <mj-text font-size="12px" font-weight="700" letter-spacing="1px" text-transform="uppercase" color="#2563eb" padding-bottom="8px">
                Detalles de la recogida
              </mj-text>
              <mj-text><span style="color: #64748b;">Fecha:</span> <strong>${e(p.servicio.fecha)}</strong></mj-text>
              <mj-text padding-top="4px"><span style="color: #64748b;">Hora:</span> <strong>${e(p.servicio.hora)}</strong></mj-text>
              <mj-text padding-top="4px"><span style="color: #64748b;">Dirección:</span> <strong>${e(p.servicio.direccionRecogida)}</strong></mj-text>
            </mj-column>
          </mj-section>

          <!-- Lavadero asignado -->
          <mj-section background-color="#ffffff" padding="0 24px 14px 24px">
            <mj-column background-color="#f8fafc" border="1px solid #e2e8f0" border-radius="10px" padding="16px 18px">
              <mj-text font-size="12px" font-weight="700" letter-spacing="1px" text-transform="uppercase" color="#2563eb" padding-bottom="8px">
                Lavadero asignado
              </mj-text>
              <mj-text><span style="color: #64748b;">Nombre:</span> <strong>${e(lavaderoNombre)}</strong></mj-text>
              ${lavaderoDireccion ? `<mj-text padding-top="4px"><span style="color: #64748b;">Ubicación:</span> <strong>${e(lavaderoDireccion)}</strong></mj-text>` : ''}
            </mj-column>
          </mj-section>

          <!-- Resumen del pago -->
          <mj-section background-color="#ffffff" padding="0 24px 14px 24px">
            <mj-column background-color="#f8fafc" border="1px solid #e2e8f0" border-radius="10px" padding="16px 18px">
              <mj-text font-size="12px" font-weight="700" letter-spacing="1px" text-transform="uppercase" color="#2563eb" padding-bottom="8px">
                Resumen del pago
              </mj-text>
              <mj-table padding="0">
                <tr>
                  <td style="font-size: 14px; color: #64748b; padding: 4px 0;">Total del servicio</td>
                  <td style="text-align: right; font-size: 20px; font-weight: bold; color: #1d4ed8; padding: 4px 0;">${e(p.servicio.precioTotal)}</td>
                </tr>
              </mj-table>
            </mj-column>
          </mj-section>

          <!-- Footer -->
          <mj-section background-color="#ffffff" padding="6px 24px 24px 24px" border-radius="0 0 12px 12px">
            <mj-column>
              <mj-text font-size="13px" color="#64748b">
                Puedes seguir el estado de tu servicio en tiempo real desde la app de Lavacarti.
              </mj-text>
              <mj-text font-size="13px" color="#64748b" padding-top="14px">
                Atentamente,<br /><strong style="color: #1e293b;">Equipo Lavacarti Colombia</strong>
              </mj-text>
            </mj-column>
          </mj-section>
        </mj-body>
      </mjml>
    `;

    const { html, errors } = await mjml2html(mjmlString);
    if (errors && errors.length > 0) {
      this.logger.warn(`[MJML] Advertencias de compilación: ${JSON.stringify(errors)}`);
    }

    return { to: p.cliente.email, from: this.fromEmail, subject, text, html };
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

  /**
   * HU10 – Notifica al cliente que un conductor aceptó su servicio.
   */
  async notificarClienteConductorAsignado(payload: NotificacionConductorAsignadoPayload): Promise<boolean> {
    if (!payload.cliente.email) {
      this.logger.warn('[HU10] El cliente no tiene email registrado; no se envía la confirmación.');
      return false;
    }
    const plantilla = await this.generarPlantillaConductorAsignado(payload);
    return this.enviarEmail(plantilla);
  }

  /**
   * HU30 – Notifica al administrador cuando un usuario radica una nueva PQRS.
   */
  async notificarNuevaPqrsAlAdmin(payload: NotificacionNuevaPqrsPayload): Promise<boolean> {
    const e = escaparHtml;
    const dashboardUrl = (
      this.config.get<string>('DASHBOARD_ORIGIN') || 'http://localhost:5173'
    ).replace(/\/+$/, '');
    const subject = `[PQRS Radicado #${payload.radicado}] Nueva solicitud radicada (${payload.tipo.toUpperCase()})`;
    const text =
      `Se ha radicado una nueva solicitud en el sistema de PQRS.\n\n` +
      `Radicado: #${payload.radicado}\n` +
      `Tipo: ${payload.tipo.toUpperCase()}\n` +
      `Asunto: ${payload.asunto}\n` +
      `Solicitante: ${payload.solicitanteNombre}${payload.solicitanteEmail ? ` <${payload.solicitanteEmail}>` : ''}\n` +
      (payload.servicioResumen ? `Servicio Asociado: ${payload.servicioResumen}\n` : '') +
      `Descripción:\n${payload.descripcion}\n\n` +
      `Ingresa al panel administrativo de Lavacarti para revisar y responder esta solicitud: ${dashboardUrl}/pqrs`;

    const mjmlString = `
      <mjml>
        <mj-head>
          <mj-title>${e(subject)}</mj-title>
          <mj-attributes>
            <mj-all font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" />
            <mj-text font-size="14px" color="#334155" line-height="22px" padding="0" />
            <mj-section padding="0" />
          </mj-attributes>
        </mj-head>
        <mj-body background-color="#f1f5f9">
          <mj-section background-color="#1e293b" padding="28px 24px" border-radius="12px 12px 0 0">
            <mj-column>
              <mj-text font-size="12px" font-weight="700" letter-spacing="1.5px" text-transform="uppercase" color="#38bdf8" padding-bottom="6px">
                Lavacarti — Notificación Administrativa
              </mj-text>
              <mj-text font-size="22px" font-weight="700" color="#ffffff" line-height="28px">
                Nueva PQRS Radicada
              </mj-text>
            </mj-column>
          </mj-section>

          <mj-section background-color="#ffffff" padding="24px 24px 16px 24px">
            <mj-column background-color="#f8fafc" border="1px solid #e2e8f0" border-radius="10px" padding="16px 18px">
              <mj-text font-size="12px" font-weight="700" letter-spacing="1px" text-transform="uppercase" color="#0284c7" padding-bottom="8px">
                Detalles del Radicado
              </mj-text>
              <mj-text><span style="color: #64748b;">Número de Radicado:</span> <strong style="font-size: 16px; color: #0284c7;">#${e(payload.radicado)}</strong></mj-text>
              <mj-text padding-top="6px"><span style="color: #64748b;">Tipo:</span> <strong style="text-transform: uppercase;">${e(payload.tipo)}</strong></mj-text>
              <mj-text padding-top="6px"><span style="color: #64748b;">Asunto:</span> <strong>${e(payload.asunto)}</strong></mj-text>
              <mj-text padding-top="6px"><span style="color: #64748b;">Solicitante:</span> <strong>${e(payload.solicitanteNombre)}</strong>${payload.solicitanteEmail ? ` <span style="color: #64748b; font-size: 12px;">(${e(payload.solicitanteEmail)})</span>` : ''}</mj-text>
              ${payload.servicioResumen ? `<mj-text padding-top="6px"><span style="color: #64748b;">Servicio Asociado:</span> <strong>${e(payload.servicioResumen)}</strong></mj-text>` : ''}
            </mj-column>
          </mj-section>

          <mj-section background-color="#ffffff" padding="0 24px 20px 24px">
            <mj-column background-color="#ffffff" border="1px solid #e2e8f0" border-radius="10px" padding="16px 18px">
              <mj-text font-size="12px" font-weight="700" letter-spacing="1px" text-transform="uppercase" color="#64748b" padding-bottom="8px">
                Descripción / Motivo
              </mj-text>
              <mj-text font-size="14px" color="#1e293b" line-height="22px">
                ${e(payload.descripcion)}
              </mj-text>
            </mj-column>
          </mj-section>

          <mj-section background-color="#ffffff" padding="0 24px 24px 24px">
            <mj-column>
              <mj-button background-color="#0284c7" color="#ffffff" font-weight="600" font-size="14px" border-radius="8px" href="${dashboardUrl}/pqrs" padding="0">
                Ver en Panel Administrativo
              </mj-button>
            </mj-column>
          </mj-section>

          <mj-section background-color="#ffffff" padding="6px 24px 24px 24px" border-radius="0 0 12px 12px">
            <mj-column>
              <mj-text font-size="12px" color="#94a3b8">
                Este es un mensaje automático generado tras la radicación de una PQRS en Lavacarti.
              </mj-text>
            </mj-column>
          </mj-section>
        </mj-body>
      </mjml>
    `;

    try {
      const { html, errors } = await mjml2html(mjmlString);
      if (errors && errors.length > 0) {
        this.logger.warn(`[MJML] Advertencias al compilar PQRS: ${JSON.stringify(errors)}`);
      }
      return this.enviarEmail({ to: this.adminEmail, from: this.fromEmail, subject, text, html });
    } catch (err) {
      this.logger.error(`Error generando plantilla de PQRS: ${(err as Error).message}`);
      return false;
    }
  }

  /**
   * HU30 – Notifica al usuario cuando el administrador actualiza el estado o emite una respuesta oficial a su PQRS.
   */
  async notificarActualizacionPqrsAlUsuario(payload: NotificacionActualizacionPqrsPayload): Promise<boolean> {
    if (!payload.destinatarioEmail) {
      this.logger.warn('[HU30] El usuario no tiene email registrado; no se envía la actualización de PQRS.');
      return false;
    }
    const e = escaparHtml;
    const mapaEstados: Record<string, string> = {
      abierto: 'Radicada',
      en_proceso: 'En gestión',
      resuelto: 'Respondida',
      cerrado: 'Cerrada',
    };
    const estadoLegible = mapaEstados[payload.estado] || payload.estado;
    const subject = `[PQRS Radicado #${payload.radicado}] Actualización de tu solicitud: ${estadoLegible}`;
    const text =
      `Hola ${payload.destinatarioNombre},\n\n` +
      `Te informamos que tu PQRS con número de radicado #${payload.radicado} ha sido actualizada.\n\n` +
      `Estado actual: ${estadoLegible}\n` +
      `Tipo: ${payload.tipo.toUpperCase()}\n` +
      `Asunto: ${payload.asunto}\n` +
      (payload.respuestaAdmin ? `\nRespuesta Oficial de la Administración:\n${payload.respuestaAdmin}\n` : '') +
      `\nPuedes consultar todos los detalles en la app móvil ingresando a tu Perfil > PQRS y Soporte.\n\n` +
      `Equipo de Soporte Lavacarti.`;

    const mjmlString = `
      <mjml>
        <mj-head>
          <mj-title>${e(subject)}</mj-title>
          <mj-attributes>
            <mj-all font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" />
            <mj-text font-size="14px" color="#334155" line-height="22px" padding="0" />
            <mj-section padding="0" />
          </mj-attributes>
        </mj-head>
        <mj-body background-color="#f1f5f9">
          <mj-section background-color="#0284c7" padding="28px 24px" border-radius="12px 12px 0 0">
            <mj-column>
              <mj-text font-size="12px" font-weight="700" letter-spacing="1.5px" text-transform="uppercase" color="#e0f2fe" padding-bottom="6px">
                Lavacarti — Atención al Usuario
              </mj-text>
              <mj-text font-size="22px" font-weight="700" color="#ffffff" line-height="28px">
                Actualización de tu PQRS
              </mj-text>
            </mj-column>
          </mj-section>

          <mj-section background-color="#ffffff" padding="24px 24px 16px 24px">
            <mj-column>
              <mj-text font-size="16px" font-weight="600" color="#0f172a" padding-bottom="8px">
                Hola ${e(payload.destinatarioNombre)},
              </mj-text>
              <mj-text color="#475569" line-height="22px">
                Te informamos que el equipo administrativo ha actualizado el estado de tu solicitud de PQRS.
              </mj-text>
            </mj-column>
          </mj-section>

          <mj-section background-color="#ffffff" padding="0 24px 16px 24px">
            <mj-column background-color="#f8fafc" border="1px solid #e2e8f0" border-radius="10px" padding="16px 18px">
              <mj-text font-size="12px" font-weight="700" letter-spacing="1px" text-transform="uppercase" color="#0284c7" padding-bottom="8px">
                Estado del Radicado
              </mj-text>
              <mj-text><span style="color: #64748b;">Número de Radicado:</span> <strong style="font-size: 16px; color: #0284c7;">#${e(payload.radicado)}</strong></mj-text>
              <mj-text padding-top="6px"><span style="color: #64748b;">Asunto:</span> <strong>${e(payload.asunto)}</strong></mj-text>
              <mj-text padding-top="6px"><span style="color: #64748b;">Nuevo Estado:</span> <strong style="color: #0369a1; text-transform: uppercase;">${e(estadoLegible)}</strong></mj-text>
            </mj-column>
          </mj-section>

          ${
            payload.respuestaAdmin
              ? `
          <mj-section background-color="#ffffff" padding="0 24px 20px 24px">
            <mj-column background-color="#f0fdf4" border="1px solid #bbf7d0" border-radius="10px" padding="16px 18px">
              <mj-text font-size="12px" font-weight="700" letter-spacing="1px" text-transform="uppercase" color="#15803d" padding-bottom="8px">
                Respuesta Oficial de la Administración
              </mj-text>
              <mj-text font-size="14px" color="#166534" line-height="22px">
                ${e(payload.respuestaAdmin)}
              </mj-text>
            </mj-column>
          </mj-section>`
              : ''
          }

          <mj-section background-color="#ffffff" padding="0 24px 24px 24px">
            <mj-column>
              <mj-text font-size="13px" color="#64748b" line-height="20px">
                Puedes consultar todos los detalles y el historial completo de tu caso ingresando a la aplicación móvil en la sección <strong>Perfil &gt; PQRS y Soporte</strong>.
              </mj-text>
            </mj-column>
          </mj-section>

          <mj-section background-color="#ffffff" padding="6px 24px 24px 24px" border-radius="0 0 12px 12px">
            <mj-column>
              <mj-text font-size="12px" color="#94a3b8">
                Este mensaje fue generado automáticamente. Por favor no respondas a este correo.
              </mj-text>
            </mj-column>
          </mj-section>
        </mj-body>
      </mjml>
    `;

    try {
      const { html, errors } = await mjml2html(mjmlString);
      if (errors && errors.length > 0) {
        this.logger.warn(`[MJML] Advertencias al compilar actualización de PQRS: ${JSON.stringify(errors)}`);
      }
      return this.enviarEmail({ to: payload.destinatarioEmail, from: this.fromEmail, subject, text, html });
    } catch (err) {
      this.logger.error(`Error generando plantilla de actualización de PQRS: ${(err as Error).message}`);
      return false;
    }
  }

  /**
   * HU39 – Recordatorio predictivo de lavado según historial de uso y clima local.
   */
  async notificarRecordatorioLavado(payload: NotificacionRecordatorioLavadoPayload): Promise<boolean> {
    if (!payload.destinatarioEmail) {
      this.logger.warn('[HU39] El cliente no tiene email registrado; no se envía el recordatorio.');
      return false;
    }
    const e = escaparHtml;
    const subject = '☀️ ¡Día ideal para lavar tu vehículo en LavaCarTi!';
    const text =
      `Hola ${payload.destinatarioNombre},\n\n` +
      `Han pasado ${payload.diasDesdeUltimoLavado} días desde tu último lavado y se prevé un clima favorable (${payload.pronosticoClima}). ¿Agendamos el nuevo servicio?\n\n` +
      `Ingresa a la aplicación móvil de LavaCarTi para reservar tu próximo lavado de forma rápida y segura.\n\n` +
      `Equipo LavaCarTi Colombia.`;

    const mjmlString = `
      <mjml>
        <mj-head>
          <mj-title>${e(subject)}</mj-title>
          <mj-attributes>
            <mj-all font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" />
            <mj-text font-size="14px" color="#334155" line-height="22px" padding="0" />
            <mj-section padding="0" />
          </mj-attributes>
        </mj-head>
        <mj-body background-color="#f8fafc">
          <mj-section background-color="#0284c7" padding="28px 24px" border-radius="12px 12px 0 0">
            <mj-column>
              <mj-text font-size="12px" font-weight="700" letter-spacing="1.5px" text-transform="uppercase" color="#e0f2fe" padding-bottom="6px">
                Lavacarti — Recordatorio Inteligente
              </mj-text>
              <mj-text font-size="22px" font-weight="700" color="#ffffff" line-height="28px">
                ☀️ ¡Es un buen momento para lavar tu vehículo!
              </mj-text>
            </mj-column>
          </mj-section>

          <mj-section background-color="#ffffff" padding="24px 24px 16px 24px">
            <mj-column>
              <mj-text font-size="16px" font-weight="600" color="#0f172a" padding-bottom="8px">
                Hola ${e(payload.destinatarioNombre)},
              </mj-text>
              <mj-text color="#475569" line-height="22px">
                Notamos que han transcurrido <strong>${payload.diasDesdeUltimoLavado} días</strong> desde tu último servicio de lavado.
              </mj-text>
            </mj-column>
          </mj-section>

          <mj-section background-color="#ffffff" padding="0 24px 20px 24px">
            <mj-column background-color="#eff6ff" border="1px solid #bfdbfe" border-radius="10px" padding="16px 18px">
              <mj-text font-size="12px" font-weight="700" letter-spacing="1px" text-transform="uppercase" color="#0284c7" padding-bottom="6px">
                Pronóstico del Clima en tu Zona
              </mj-text>
              <mj-text font-size="15px" color="#1e3a8a" font-weight="500">
                🌤️ Se prevén condiciones favorables: <strong>${e(payload.pronosticoClima)}</strong>
              </mj-text>
              <mj-text font-size="13px" color="#475569" padding-top="8px">
                Aprovecha el buen tiempo para mantener tu vehículo impecable y protegido.
              </mj-text>
            </mj-column>
          </mj-section>

          <mj-section background-color="#ffffff" padding="6px 24px 24px 24px" border-radius="0 0 12px 12px">
            <mj-column>
              <mj-text font-size="13px" color="#64748b" padding-top="10px">
                Atentamente,<br /><strong style="color: #1e293b;">Equipo LavaCarTi Colombia</strong>
              </mj-text>
            </mj-column>
          </mj-section>
        </mj-body>
      </mjml>
    `;

    try {
      const { html, errors } = await mjml2html(mjmlString);
      if (errors && errors.length > 0) {
        this.logger.warn(`[MJML] Advertencias al compilar recordatorio: ${JSON.stringify(errors)}`);
      }
      return this.enviarEmail({ to: payload.destinatarioEmail, from: this.fromEmail, subject, text, html });
    } catch (err) {
      this.logger.error(`Error generando plantilla de recordatorio: ${(err as Error).message}`);
      return false;
    }
  }
}
