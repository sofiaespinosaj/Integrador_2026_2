import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  FuenteVerificacion,
  ResultadoOrquestacion,
  ResultadoVerificacion,
  VerificacionDetalleFuente,
} from './interfaces/verificaciones.interfaces.js';
import {
  DestinatarioConductor,
  TwilioNotificationService,
} from './twilio-notification.service.js';

export function normalizarResultadoFuente(raw: any): ResultadoVerificacion {
  const s = String(raw || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  if (['aprobado', 'sin_hallazgos', 'valido', 'vigente', 'ok'].includes(s)) {
    return 'aprobado';
  }
  if (['con_hallazgos', 'rechazado', 'invalido', 'vencida', 'vencido', 'suspendida', 'cancelada'].includes(s)) {
    return 'con_hallazgos';
  }
  return 'error_consulta';
}

/**
 * Función pura que consolida los resultados individuales de las tres fuentes
 * (Policía Nacional, SIMIT, RUNT) y determina el estado final del conductor.
 * En la tabla conductores de PostgreSQL el enum estado_verificacion admite:
 * 'pendiente' | 'verificado' | 'rechazado'.
 */
export function evaluarConsolidado(
  policia: VerificacionDetalleFuente,
  simit: VerificacionDetalleFuente,
  runt: VerificacionDetalleFuente,
): {
  estado_consolidado: 'verificado' | 'pendiente';
  disponibilidad_asignada: 'inactivo';
  todas_aprobadas: boolean;
  fuentesConHallazgos: VerificacionDetalleFuente[];
} {
  const todasAprobadas =
    policia.resultado === 'aprobado' &&
    simit.resultado === 'aprobado' &&
    runt.resultado === 'aprobado';

  const fuentesConHallazgos: VerificacionDetalleFuente[] = [];
  if (policia.resultado !== 'aprobado') fuentesConHallazgos.push(policia);
  if (simit.resultado !== 'aprobado') fuentesConHallazgos.push(simit);
  if (runt.resultado !== 'aprobado') fuentesConHallazgos.push(runt);

  if (todasAprobadas) {
    return {
      estado_consolidado: 'verificado',
      disponibilidad_asignada: 'inactivo', // Inactivo listo para ponerse en línea desde la app
      todas_aprobadas: true,
      fuentesConHallazgos: [],
    };
  }

  return {
    estado_consolidado: 'pendiente',
    disponibilidad_asignada: 'inactivo', // En PostgreSQL el enum estado_conductor solo admite 'disponible', 'ocupado', 'inactivo'
    todas_aprobadas: false,
    fuentesConHallazgos,
  };
}

@Injectable()
export class VerificacionesOrchestratorService {
  private readonly logger = new Logger(VerificacionesOrchestratorService.name);
  private readonly admin: SupabaseClient;

  constructor(
    private readonly config: ConfigService,
    private readonly twilioService: TwilioNotificationService,
  ) {
    const url = config.getOrThrow<string>('SUPABASE_URL');
    const serviceKey = config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');
    this.admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  /**
   * Ejecuta la consulta en el microservicio SIMIT y sondea periódicamente
   * hasta obtener el resultado o superar el tiempo límite.
   */
  async ejecutarConsultaSimitConSondeo(
    conductorId: string,
    cedula: string,
    timeoutMs: number = 60000,
  ): Promise<VerificacionDetalleFuente> {
    const consultadoAt = new Date().toISOString();
    const runtServiceUrl = this.config
      .get<string>('RUNT_SERVICE_URL', 'http://localhost:8001')
      .replace(/\/+$/, '');
    const apiKey = this.config.get<string>(
      'RUNT_SERVICE_API_KEY',
      'lavacarti-internal-secret-key-2026',
    );

    try {
      this.logger.log(`[ORQUESTADOR] Encolando consulta SIMIT para ${cedula}...`);
      const createRes = await fetch(`${runtServiceUrl}/simit/consultar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey,
        },
        body: JSON.stringify({ conductor_id: conductorId, cedula }),
      });

      if (!createRes.ok) {
        const errText = await createRes.text();
        return {
          fuente: 'simit',
          resultado: 'error_consulta',
          detalle: `Fallo al encolar consulta SIMIT (HTTP ${createRes.status}): ${errText}`,
          consultado_at: consultadoAt,
        };
      }

      const createData = (await createRes.json()) as { job_id: string };
      const jobId = createData.job_id;
      this.logger.log(`[ORQUESTADOR] SIMIT Job ID=${jobId}. Iniciando sondeo...`);

      // Sondeo
      const intervalMs = 2500;
      const maxIntentos = Math.ceil(timeoutMs / intervalMs);

      for (let i = 0; i < maxIntentos; i++) {
        await new Promise((r) => setTimeout(r, intervalMs));

        try {
          const statusRes = await fetch(`${runtServiceUrl}/simit/status/${jobId}`, {
            headers: { 'X-API-Key': apiKey },
          });

          if (!statusRes.ok) continue;

          const statusData = (await statusRes.json()) as any;
          if (statusData.estado === 'Procesado' && statusData.resultado) {
            const rawRes = statusData.resultado;
            const resNormalizado = normalizarResultadoFuente(rawRes.resultado || rawRes.resultado_enum);

            return {
              fuente: 'simit',
              resultado: resNormalizado,
              detalle: rawRes.detalle || 'Consulta SIMIT finalizada.',
              evidencia_url: rawRes.evidencia_url || null,
              consultado_at: rawRes.consultado_at || consultadoAt,
              job_id: jobId,
            };
          }

          if (statusData.estado === 'Error' || statusData.estado === 'Cancelado') {
            return {
              fuente: 'simit',
              resultado: 'error_consulta',
              detalle: statusData.error || 'La consulta SIMIT finalizó en estado de error.',
              consultado_at: consultadoAt,
              job_id: jobId,
            };
          }
        } catch (sondeoErr) {
          this.logger.warn(`Error en sondeo SIMIT ${jobId}: ${(sondeoErr as Error).message}`);
        }
      }

      return {
        fuente: 'simit',
        resultado: 'error_consulta',
        detalle: 'Tiempo límite de espera superado al consultar portal SIMIT.',
        consultado_at: consultadoAt,
        job_id: jobId,
      };
    } catch (e) {
      return {
        fuente: 'simit',
        resultado: 'error_consulta',
        detalle: `Excepción comunicando con microservicio SIMIT: ${(e as Error).message}`,
        consultado_at: consultadoAt,
      };
    }
  }

  /**
   * Ejecuta la consulta en el microservicio RUNT Licencias y sondea periódicamente
   * hasta obtener el resultado o superar el tiempo límite.
   */
  async ejecutarConsultaRuntConSondeo(
    conductorId: string,
    cedula: string,
    primerApellido: string,
    timeoutMs: number = 60000,
  ): Promise<VerificacionDetalleFuente> {
    const consultadoAt = new Date().toISOString();
    const runtServiceUrl = this.config
      .get<string>('RUNT_SERVICE_URL', 'http://localhost:8001')
      .replace(/\/+$/, '');
    const apiKey = this.config.get<string>(
      'RUNT_SERVICE_API_KEY',
      'lavacarti-internal-secret-key-2026',
    );

    try {
      this.logger.log(`[ORQUESTADOR] Encolando consulta RUNT Licencia para ${cedula} (${primerApellido})...`);
      const createRes = await fetch(`${runtServiceUrl}/runt-licencia/consultar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey,
        },
        body: JSON.stringify({
          conductor_id: conductorId,
          cedula,
          primer_apellido: primerApellido,
          tipo_documento: 'C',
        }),
      });

      if (!createRes.ok) {
        const errText = await createRes.text();
        return {
          fuente: 'runt',
          resultado: 'error_consulta',
          detalle: `Fallo al encolar consulta RUNT Licencia (HTTP ${createRes.status}): ${errText}`,
          consultado_at: consultadoAt,
        };
      }

      const createData = (await createRes.json()) as { job_id: string };
      const jobId = createData.job_id;
      this.logger.log(`[ORQUESTADOR] RUNT Job ID=${jobId}. Iniciando sondeo...`);

      const intervalMs = 2500;
      const maxIntentos = Math.ceil(timeoutMs / intervalMs);

      for (let i = 0; i < maxIntentos; i++) {
        await new Promise((r) => setTimeout(r, intervalMs));

        try {
          const statusRes = await fetch(`${runtServiceUrl}/runt-licencia/status/${jobId}`, {
            headers: { 'X-API-Key': apiKey },
          });

          if (!statusRes.ok) continue;

          const statusData = (await statusRes.json()) as any;
          if (statusData.estado === 'Procesado' && statusData.resultado) {
            const rawRes = statusData.resultado;
            const resEvaluacion = rawRes.resultado_evaluacion || rawRes.resultado;
            const resNormalizado = normalizarResultadoFuente(resEvaluacion);

            return {
              fuente: 'runt',
              resultado: resNormalizado,
              detalle:
                rawRes.motivo_hallazgo ||
                rawRes.detalle ||
                'Consulta RUNT Licencia procesada.',
              evidencia_url: rawRes.evidencia_url || null,
              consultado_at: rawRes.consultado_at || consultadoAt,
              job_id: jobId,
            };
          }

          if (statusData.estado === 'Error' || statusData.estado === 'Cancelado') {
            return {
              fuente: 'runt',
              resultado: 'error_consulta',
              detalle: statusData.error || 'La consulta RUNT Licencia finalizó en estado de error.',
              consultado_at: consultadoAt,
              job_id: jobId,
            };
          }
        } catch (sondeoErr) {
          this.logger.warn(`Error en sondeo RUNT ${jobId}: ${(sondeoErr as Error).message}`);
        }
      }

      return {
        fuente: 'runt',
        resultado: 'error_consulta',
        detalle: 'Tiempo límite de espera superado al consultar portal RUNT Licencias.',
        consultado_at: consultadoAt,
        job_id: jobId,
      };
    } catch (e) {
      return {
        fuente: 'runt',
        resultado: 'error_consulta',
        detalle: `Excepción comunicando con microservicio RUNT: ${(e as Error).message}`,
        consultado_at: consultadoAt,
      };
    }
  }

  /**
   * Ejecuta la consulta en el microservicio de Policía Nacional y sondea periódicamente
   * hasta obtener el resultado o superar el tiempo límite.
   */
  async ejecutarConsultaPoliciaConSondeo(
    conductorId: string,
    cedula: string,
    primerApellido?: string,
    timeoutMs: number = 60000,
  ): Promise<VerificacionDetalleFuente> {
    const consultadoAt = new Date().toISOString();
    const runtServiceUrl = this.config
      .get<string>('RUNT_SERVICE_URL', 'http://localhost:8001')
      .replace(/\/+$/, '');
    const apiKey = this.config.get<string>(
      'RUNT_SERVICE_API_KEY',
      'lavacarti-internal-secret-key-2026',
    );

    try {
      this.logger.log(`[ORQUESTADOR] Encolando consulta Policía Nacional para ${cedula}...`);
      const createRes = await fetch(`${runtServiceUrl}/policia/consultar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey,
        },
        body: JSON.stringify({
          conductor_id: conductorId,
          cedula,
          primer_apellido: primerApellido,
          tipo_documento: 'CC',
        }),
      });

      if (!createRes.ok) {
        const errText = await createRes.text();
        return {
          fuente: 'policia',
          resultado: 'error_consulta',
          detalle: `Fallo al encolar consulta Policía Nacional (HTTP ${createRes.status}): ${errText}`,
          consultado_at: consultadoAt,
        };
      }

      const createData = (await createRes.json()) as { job_id: string };
      const jobId = createData.job_id;
      this.logger.log(`[ORQUESTADOR] Policía Job ID=${jobId}. Iniciando sondeo...`);

      const intervalMs = 2500;
      const maxIntentos = Math.ceil(timeoutMs / intervalMs);

      for (let i = 0; i < maxIntentos; i++) {
        await new Promise((r) => setTimeout(r, intervalMs));

        try {
          const statusRes = await fetch(`${runtServiceUrl}/policia/status/${jobId}`, {
            headers: { 'X-API-Key': apiKey },
          });

          if (!statusRes.ok) continue;

          const statusData = (await statusRes.json()) as any;
          if (statusData.estado === 'Procesado' && statusData.resultado) {
            const rawRes = statusData.resultado;
            const resNormalizado = normalizarResultadoFuente(rawRes.resultado);

            return {
              fuente: 'policia',
              resultado: resNormalizado,
              detalle: rawRes.detalle || 'Consulta Policía Nacional procesada.',
              evidencia_url: rawRes.evidencia_url || null,
              consultado_at: rawRes.consultado_at || consultadoAt,
              job_id: jobId,
            };
          }

          if (statusData.estado === 'Error' || statusData.estado === 'Cancelado') {
            return {
              fuente: 'policia',
              resultado: 'error_consulta',
              detalle: statusData.error || 'La consulta Policía Nacional finalizó en estado de error.',
              consultado_at: consultadoAt,
              job_id: jobId,
            };
          }
        } catch (sondeoErr) {
          this.logger.warn(`Error en sondeo Policía ${jobId}: ${(sondeoErr as Error).message}`);
        }
      }

      return {
        fuente: 'policia',
        resultado: 'error_consulta',
        detalle: 'Tiempo límite de espera superado al consultar portal Policía Nacional.',
        consultado_at: consultadoAt,
        job_id: jobId,
      };
    } catch (e) {
      return {
        fuente: 'policia',
        resultado: 'error_consulta',
        detalle: `Excepción comunicando con microservicio Policía: ${(e as Error).message}`,
        consultado_at: consultadoAt,
      };
    }
  }

  /**
   * Orquestador Concurrente Principal:
   * Dispara simultáneamente mediante Promise.allSettled las tres fuentes:
   * - Policía Nacional (Worker en runt_service con polling)
   * - SIMIT (Worker en runt_service con polling)
   * - RUNT Licencia (Worker en runt_service con polling)
   *
   * Consolida resultados, actualiza la base de datos y despacha las notificaciones
   * pertinentes mediante Twilio.
   */
  async orquestarVerificacionesConductor(
    conductorId: string,
    cedula: string,
    primerApellido: string,
    conductorInfo?: { nombre?: string; email?: string; telefono?: string },
  ): Promise<ResultadoOrquestacion> {
    this.logger.log(
      `========================================================================\n` +
      `[ORQUESTADOR] INICIANDO VERIFICACIÓN CONCURRENTE (HU34)\n` +
      `Conductor ID: ${conductorId} | Cédula: ${cedula} | Primer Apellido: ${primerApellido}\n` +
      `========================================================================`,
    );

    // 1. Obtener datos complementarios del conductor si no vienen provistos
    // Se consulta la tabla 'conductores' y 'auth.users' de Supabase mediante 'user_id'
    let nombreConductor = conductorInfo?.nombre;
    let emailConductor = conductorInfo?.email;
    let telefonoConductor = conductorInfo?.telefono;

    if (!nombreConductor || !emailConductor) {
      try {
        let condDb: any = null;
        const { data: porId, error: errId } = await this.admin
          .from('conductores')
          .select('nombre, apellido, user_id, telefono')
          .eq('id', conductorId)
          .maybeSingle();

        if (porId) {
          condDb = porId;
        } else {
          const { data: porUserId, error: errUserId } = await this.admin
            .from('conductores')
            .select('nombre, apellido, user_id, telefono')
            .eq('user_id', conductorId)
            .maybeSingle();
          if (porUserId) condDb = porUserId;
          if (errUserId) this.logger.warn(`Error buscando conductor por user_id ${conductorId}: ${errUserId.message}`);
        }

        if (errId && !condDb) {
          this.logger.warn(`Error buscando conductor por id ${conductorId}: ${errId.message}`);
        }

        if (condDb) {
          nombreConductor =
            nombreConductor || `${condDb.nombre || ''} ${condDb.apellido || ''}`.trim() || 'Conductor Lavacarti';
          telefonoConductor = telefonoConductor || condDb.telefono;

          // Consulta de correo electrónico directamente desde auth.users usando user_id
          if (condDb.user_id && !emailConductor) {
            const { data: userAuth, error: authErr } = await this.admin.auth.admin.getUserById(condDb.user_id);
            if (userAuth?.user?.email) {
              emailConductor = userAuth.user.email;
              this.logger.log(
                `[ORQUESTADOR] Correo del conductor recuperado desde auth.users para user_id=${condDb.user_id}: ${emailConductor}`,
              );
            } else if (authErr) {
              this.logger.warn(
                `[ORQUESTADOR] Error consultando auth.users para user_id=${condDb.user_id}: ${authErr.message}`,
              );
            }
          }
        }
      } catch (errDb) {
        this.logger.warn(`No se pudieron cargar datos adicionales del conductor: ${(errDb as Error).message}`);
      }
    }

    nombreConductor = nombreConductor || 'Conductor Lavacarti';
    emailConductor = emailConductor || '';

    // 2. Disparar concurrentemente las tres tareas con Promise.allSettled
    const [policiaSettled, simitSettled, runtSettled] = await Promise.allSettled([
      this.ejecutarConsultaPoliciaConSondeo(conductorId, cedula, primerApellido),
      this.ejecutarConsultaSimitConSondeo(conductorId, cedula),
      this.ejecutarConsultaRuntConSondeo(conductorId, cedula, primerApellido),
    ]);

    // 3. Procesar resultados de cada tarea garantizando valores normalizados
    const policiaRes: VerificacionDetalleFuente =
      policiaSettled.status === 'fulfilled'
        ? {
            fuente: 'policia',
            resultado: policiaSettled.value.resultado,
            detalle: policiaSettled.value.detalle,
            evidencia_url: policiaSettled.value.evidencia_url,
            consultado_at: policiaSettled.value.consultado_at,
          }
        : {
            fuente: 'policia',
            resultado: 'error_consulta',
            detalle: `Fallo no capturado en servicio Policía Nacional: ${policiaSettled.reason?.message || policiaSettled.reason}`,
            consultado_at: new Date().toISOString(),
          };

    const simitRes: VerificacionDetalleFuente =
      simitSettled.status === 'fulfilled'
        ? simitSettled.value
        : {
            fuente: 'simit',
            resultado: 'error_consulta',
            detalle: `Fallo no capturado en servicio SIMIT: ${simitSettled.reason?.message || simitSettled.reason}`,
            consultado_at: new Date().toISOString(),
          };

    const runtRes: VerificacionDetalleFuente =
      runtSettled.status === 'fulfilled'
        ? runtSettled.value
        : {
            fuente: 'runt',
            resultado: 'error_consulta',
            detalle: `Fallo no capturado en servicio RUNT: ${runtSettled.reason?.message || runtSettled.reason}`,
            consultado_at: new Date().toISOString(),
          };

    this.logger.log(
      `[ORQUESTADOR RESULTADOS INDIVIDUALES]\n` +
      `  - Policía: ${policiaRes.resultado} (${policiaRes.detalle})\n` +
      `  - SIMIT:   ${simitRes.resultado} (${simitRes.detalle})\n` +
      `  - RUNT:    ${runtRes.resultado} (${runtRes.detalle})`,
    );

    // 4. Evaluación Consolidada
    const consolidado = evaluarConsolidado(policiaRes, simitRes, runtRes);

    // 5. Actualizar la base de datos (tabla conductores)
    try {
      const { error: updErr } = await this.admin
        .from('conductores')
        .update({
          estado_verificacion: consolidado.estado_consolidado,
          estado_disponibilidad: consolidado.disponibilidad_asignada,
        })
        .eq('id', conductorId);

      if (updErr) {
        this.logger.error(
          `Error al actualizar estado consolidado del conductor ${conductorId}: ${updErr.message}`,
        );
      } else {
        this.logger.log(
          `Conductor ${conductorId} actualizado a estado_verificacion="${consolidado.estado_consolidado}", ` +
          `estado_disponibilidad="${consolidado.disponibilidad_asignada}".`,
        );
      }
    } catch (dbErr) {
      this.logger.error(`Excepción actualizando estado en base de datos: ${(dbErr as Error).message}`);
    }

    // 6. Despachar Notificaciones Twilio
    const destinatarioConductor: DestinatarioConductor = {
      conductorId,
      nombre: nombreConductor,
      email: emailConductor,
      telefono: telefonoConductor,
    };

    let notifConductorEnviada = false;
    let notifAdminEnviada = false;

    if (consolidado.todas_aprobadas) {
      // Caso A: Todas las fuentes aprobadas
      this.logger.log(`[ORQUESTADOR] Todas las fuentes aprobadas. Enviando notificación de bienvenida al conductor.`);
      if (emailConductor) {
        notifConductorEnviada = await this.twilioService.notificarConductorAprobado(destinatarioConductor);
      }
    } else {
      // Caso B: Alguna fuente arrojó con_hallazgos o error_consulta
      this.logger.warn(
        `[ORQUESTADOR] Verificación requiere revisión. Notificando conductor y alertando al administrador.`,
      );

      // Notificar al conductor
      if (emailConductor) {
        notifConductorEnviada = await this.twilioService.notificarConductorEnRevision(destinatarioConductor);
      }

      // Encontrar la evidencia principal si está disponible
      const evidenciaPrincipal =
        policiaRes.evidencia_url ||
        simitRes.evidencia_url ||
        runtRes.evidencia_url ||
        null;

      // Despachar alerta de seguridad al Administrador
      notifAdminEnviada = await this.twilioService.notificarAdminAlerta({
        conductorId,
        nombre: nombreConductor,
        cedula,
        email: emailConductor,
        fuentesConHallazgos: consolidado.fuentesConHallazgos,
        evidenciaUrl: evidenciaPrincipal,
      });
    }

    return {
      conductor_id: conductorId,
      cedula,
      estado_consolidado: consolidado.estado_consolidado,
      disponibilidad_asignada: consolidado.disponibilidad_asignada,
      todas_aprobadas: consolidado.todas_aprobadas,
      fuentes: {
        policia: policiaRes,
        simit: simitRes,
        runt: runtRes,
      },
      notificaciones_enviadas: {
        conductor_email: notifConductorEnviada,
        admin_alerta_email: notifAdminEnviada,
      },
      timestamp: new Date().toISOString(),
    };
  }
}
