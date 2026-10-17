import { Logger } from '@nestjs/common';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NotificadorReporte, type NotificacionNueva } from '../application/notificador-reporte.js';

// HU15 · D13 · RH15-81 — Guarda la notificación en «notificaciones» (migración E) con la llave de servicio; la app la recibe al instante por Realtime. Si falla
// (por ejemplo, la migración E aún no está aplicada), NO lanza: registra un código sin ids ni textos.
type Registro = Pick<Logger, 'warn'>;

export class SupabaseNotificadorReporte extends NotificadorReporte {
  constructor(
    private readonly admin: SupabaseClient,
    private readonly logger: Registro = new Logger(SupabaseNotificadorReporte.name),
  ) {
    super();
  }

  async notificar(n: NotificacionNueva): Promise<void> {
    try {
      const { error } = await this.admin.from('notificaciones').insert({
        user_id: n.userId,
        servicio_id: n.servicioId,
        tipo: n.tipo,
        titulo: n.titulo,
        texto: n.texto,
        ruta: n.ruta,
      });
      if (error) this.logger.warn(`NOTIFICACION_NO_CREADA codigo=${String(error.code ?? 'desconocido').slice(0, 10)}`);
    } catch {
      this.logger.warn('NOTIFICACION_NO_CREADA');
    }
  }
}
