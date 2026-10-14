// HU08 – Gestión efímera de la carrera de asignación de conductores con Redis.
// Coordina las ofertas con TTL de 120s, exclusión de conductores ya notificados
// y el lock optimista First-Come, First-Served mediante script atómico Lua.

import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { RedisService } from '../../common/redis/redis.service.js';
import {
  TwilioNotificationService,
  type NotificacionConductorAsignadoPayload,
} from '../../verificaciones/twilio-notification.service.js';

const ZONA_COLOMBIA = 'America/Bogota';

type RelacionUno<T> = T | T[] | null;
const unica = <T>(r: RelacionUno<T>): T | null => (Array.isArray(r) ? (r[0] ?? null) : r);

// HU10: columnas del esquema actual (solo lectura, sin cambios en la base).
interface FilaServicioNotificacion {
  fecha_hora_recogida: string;
  direccion_recogida: string;
  precio: number | string | null;
  clientes: RelacionUno<{ nombre: string | null; apellido: string | null; correo: string | null; user_id: string | null }>;
  vehiculos: RelacionUno<{ placa: string; marca: string | null; linea: string | null; color: string | null }>;
  lavaderos: RelacionUno<{ nombre: string; direccion: string | null }>;
}

interface FilaConductorNotificacion {
  nombre: string | null;
  apellido: string | null;
  calificacion_prom: number | string | null;
}

@Injectable()
export class AsignacionService {
  private readonly logger = new Logger(AsignacionService.name);
  private adminClient: SupabaseClient | null = null;

  constructor(
    private readonly redis: RedisService,
    @Optional() private readonly notificaciones?: TwilioNotificationService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  private get admin(): SupabaseClient {
    if (!this.adminClient) {
      if (!this.config) throw new Error('ConfigService no disponible para crear el cliente Supabase');
      this.adminClient = createClient(
        this.config.getOrThrow<string>('SUPABASE_URL'),
        this.config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
    }
    return this.adminClient;
  }

  /**
   * HU10 – Envía al cliente el correo de confirmación con el resumen del servicio y el conductor asignado.
   * Pensado para invocarse SIN await desde el controlador: nunca lanza; los errores van al log.
   */
  async notificarClienteConductorAsignado(servicioId: string, conductorId: string): Promise<void> {
    try {
      if (!this.notificaciones) {
        this.logger.warn('[HU10] TwilioNotificationService no disponible; se omite el correo al cliente.');
        return;
      }

      const { data: svcData, error: errSvc } = await this.admin
        .from('servicios')
        .select(
          'fecha_hora_recogida, direccion_recogida, precio, ' +
            'clientes(nombre, apellido, correo, user_id), ' +
            'vehiculos(placa, marca, linea, color), ' +
            'lavaderos(nombre, direccion)',
        )
        .eq('id', servicioId)
        .maybeSingle();

      if (errSvc || !svcData) {
        this.logger.error(
          `[HU10] No se pudo leer el servicio ${servicioId} para notificar: ${errSvc?.message ?? 'sin datos'}`,
        );
        return;
      }
      const svc = svcData as unknown as FilaServicioNotificacion;

      const { data: condData, error: errCond } = await this.admin
        .from('conductores')
        .select('nombre, apellido, calificacion_prom')
        .eq('id', conductorId)
        .maybeSingle();
      if (errCond) {
        this.logger.warn(`[HU10] No se pudo leer el conductor ${conductorId}: ${errCond.message}`);
      }
      const cond = (condData as FilaConductorNotificacion | null) ?? null;

      const cliente = unica(svc.clientes);
      const vehiculo = unica(svc.vehiculos);
      const lavadero = unica(svc.lavaderos);

      // Correo del cliente: columna clientes.correo y, como respaldo, el email de auth.users.
      let email = cliente?.correo?.trim() || '';
      if (!email && cliente?.user_id) {
        const { data: authData } = await this.admin.auth.admin.getUserById(cliente.user_id);
        email = authData?.user?.email ?? '';
      }
      if (!email) {
        this.logger.warn(`[HU10] El cliente del servicio ${servicioId} no tiene correo; no se notifica.`);
        return;
      }

      const fechaRecogida = new Date(svc.fecha_hora_recogida);
      const calificacion = cond?.calificacion_prom !== null && cond?.calificacion_prom !== undefined
        ? Number(cond.calificacion_prom)
        : null;

      const payload: NotificacionConductorAsignadoPayload = {
        cliente: {
          nombre: cliente?.nombre?.trim() || 'cliente',
          email,
        },
        conductor: {
          nombreCompleto: `${cond?.nombre ?? ''} ${cond?.apellido ?? ''}`.trim() || 'Conductor Lavacarti',
          calificacion: calificacion !== null && Number.isFinite(calificacion) ? calificacion : null,
        },
        vehiculo: {
          placa: vehiculo?.placa ?? '—',
          marca: vehiculo?.marca ?? null,
          linea: vehiculo?.linea ?? null,
          color: vehiculo?.color ?? null,
        },
        servicio: {
          direccionRecogida: svc.direccion_recogida,
          fecha: new Intl.DateTimeFormat('es-CO', {
            timeZone: ZONA_COLOMBIA,
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          }).format(fechaRecogida),
          hora: new Intl.DateTimeFormat('es-CO', {
            timeZone: ZONA_COLOMBIA,
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
          }).format(fechaRecogida),
          precioTotal: new Intl.NumberFormat('es-CO', {
            style: 'currency',
            currency: 'COP',
            maximumFractionDigits: 0,
          }).format(Number(svc.precio ?? 0)),
        },
        lavadero: lavadero ? { nombre: lavadero.nombre, direccion: lavadero.direccion ?? null } : null,
      };

      const enviado = await this.notificaciones.notificarClienteConductorAsignado(payload);
      if (enviado) {
        this.logger.log(`[HU10] Correo de conductor asignado enviado para el servicio ${servicioId}`);
      } else {
        this.logger.warn(`[HU10] El correo de conductor asignado no se envió para el servicio ${servicioId}`);
      }
    } catch (err) {
      this.logger.error(
        `[HU10] Error notificando al cliente del servicio ${servicioId}: ${(err as Error).message}`,
        (err as Error).stack,
      );
    }
  }

  /**
   * Registra una nueva oferta para el servicio en Redis con TTL de 120s.
   * Devuelve true si pudo crearse (sin oferta activa vigente).
   */
  async iniciarOferta(servicioId: string, candidatos: string[]): Promise<boolean> {
    const tieneOfertaActiva = await this.redis.hasActiveOffer(servicioId);
    if (tieneOfertaActiva) {
      this.logger.debug(`Servicio ${servicioId} ya tiene una oferta activa en Redis`);
      return false;
    }

    await this.redis.saveOffers(servicioId, candidatos, 120);
    await this.redis.addAlreadyNotified(servicioId, candidatos);
    this.logger.log(
      `Oferta guardada en Redis para servicio [${servicioId}] con ${candidatos.length} candidatos: [${candidatos.join(', ')}]`,
    );
    return true;
  }

  /**
   * Reinicia el conjunto `already_notified` en Redis para el servicio dado.
   * Se usa cuando la búsqueda no encontró candidatos tras excluir los ya notificados.
   */
  async resetAlreadyNotified(servicioId: string): Promise<void> {
    this.logger.log(`Reseteando Redis already_notified para servicio [${servicioId}]`);
    await this.redis.clearServicio(servicioId);
    // Note: clearServicio also removes offers and winner; safe because no active offer exists here.
  }
   
  async yaNotificados(servicioId: string): Promise<Set<string>> {
    const lista = await this.redis.getAlreadyNotified(servicioId);
    this.logger.debug(
      `Redis getAlreadyNotified para servicio [${servicioId}]: [${lista.join(', ')}]`,
    );
    return new Set(lista);
  }

  /**
   * Verifica si la oferta expiró en Redis (TTL 2 min).
   */
  async ofertaExpirada(servicioId: string): Promise<boolean> {
    const activa = await this.redis.hasActiveOffer(servicioId);
    this.logger.debug(
      `Verificando ofertaExpirada en Redis para servicio [${servicioId}]: ofertaActiva=${activa}`,
    );
    return !activa;
  }

  /**
   * Intenta adjudicar el servicio al conductor mediante el script Lua atómico SETNX.
   * Devuelve true solo si fue el primero en llegar (lock optimista).
   */
  async tryAcquireWinner(servicioId: string, conductorId: string): Promise<boolean> {
    const gano = await this.redis.acquireWinnerLock(servicioId, conductorId, 120);
    if (gano) {
      this.logger.log(`Servicio ${servicioId}: lock de ganador adquirido por conductor ${conductorId}`);
    } else {
      this.logger.warn(`Servicio ${servicioId}: conductor ${conductorId} perdió la carrera (lock no concedido)`);
    }
    return gano;
  }

  /**
   * Revierte la adjudicación en Redis si la transacción en la BD falló (ej. rowCount = 0).
   */
  async revertirWinner(servicioId: string): Promise<void> {
    await this.redis.releaseWinnerLock(servicioId);
    this.logger.warn(`Servicio ${servicioId}: lock de ganador revertido tras fallo en base de datos`);
  }

  /**
   * Registra el rechazo de la oferta por parte de un conductor.
   * Lo elimina de la lista efímera de ofertas en Redis y lo añade a already_notified.
   */
  async rechazarOferta(servicioId: string, conductorId: string): Promise<void> {
    await this.redis.removeConductorFromOffer(servicioId, conductorId);
    await this.redis.addAlreadyNotified(servicioId, [conductorId]);
    this.logger.log(`Servicio ${servicioId}: conductor ${conductorId} rechazó la oferta`);
  }

  /**
   * Limpia el estado del servicio en Redis (al finalizar el flujo con éxito).
   */
  async limpiar(servicioId: string): Promise<void> {
    await this.redis.clearServicio(servicioId);
  }
}
