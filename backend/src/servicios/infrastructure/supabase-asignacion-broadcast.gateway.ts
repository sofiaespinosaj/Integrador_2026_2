// HU08 – Implementación del broadcast usando Supabase Realtime «broadcast».
// Publica en el canal `asignaciones_ofertas_{conductorId}` para que la app del conductor
// lo escuche con su ID, y en `asignaciones_estado` para actualizar estado a los interesados.

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  AsignacionBroadcastGateway,
  type PayloadOferta,
  type PayloadEstadoServicio,
} from '../application/asignacion-broadcast.gateway.js';

@Injectable()
export class SupabaseAsignacionBroadcastGateway extends AsignacionBroadcastGateway {
  private readonly logger = new Logger(SupabaseAsignacionBroadcastGateway.name);
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    // La service_role key puede hacer broadcast sin restricciones de RLS.
    this.admin = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }

  async broadcastOferta(conductorIds: string[], payload: PayloadOferta): Promise<void> {
    // Un canal por conductor: asignaciones_ofertas_{conductorId} y oferta-conductor-{conductorId}
    const envios = conductorIds.map(async (conductorId) => {
      this.logger.log(`Preparando broadcast para el conductor [${conductorId}]`);

      // 1. Canal estándar de la arquitectura
      const canalPrincipalNombre = `asignaciones_ofertas_${conductorId}`;
      this.logger.log(
        `Emitiendo evento al canal [${canalPrincipalNombre}] con payload: ${JSON.stringify(payload, null, 2)}`,
      );
      const canalPrincipal = this.admin.channel(canalPrincipalNombre);
      await canalPrincipal.send({
        type: 'broadcast',
        event: 'oferta',
        payload,
      });
      void this.admin.removeChannel(canalPrincipal);

      // 2. Canal complementario para compatibilidad previa
      const canalAltNombre = `oferta-conductor-${conductorId}`;
      this.logger.log(
        `Emitiendo evento al canal [${canalAltNombre}] con payload: ${JSON.stringify(payload, null, 2)}`,
      );
      const canalAlt = this.admin.channel(canalAltNombre);
      await canalAlt.send({
        type: 'broadcast',
        event: 'nueva_oferta',
        payload,
      });
      void this.admin.removeChannel(canalAlt);
    });

    await Promise.allSettled(envios);
    this.logger.log(`Oferta broadcast a ${conductorIds.length} conductores (servicioId=${payload.servicioId}, ofertaId=${payload.ofertaId})`);
  }

  async broadcastEstado(payload: PayloadEstadoServicio): Promise<void> {
    try {
      // Canal global del tópico asignaciones_estado
      const canalEstado = this.admin.channel('asignaciones_estado');
      await canalEstado.send({
        type: 'broadcast',
        event: 'estado',
        payload,
      });
      void this.admin.removeChannel(canalEstado);

      // Canal puntual por servicio
      const canalSvc = this.admin.channel(`servicio-estado-${payload.servicioId}`);
      await canalSvc.send({
        type: 'broadcast',
        event: 'cambio_estado',
        payload,
      });
      void this.admin.removeChannel(canalSvc);

      this.logger.log(`Broadcast de estado emitido para servicio ${payload.servicioId} -> ${payload.nuevoEstado}`);
    } catch (err) {
      this.logger.warn(`Error en broadcastEstado: ${String(err)}`);
    }
  }
}
