import { Logger } from '@nestjs/common';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NotificadorComparativo, type NotificacionComparativaNueva } from '../application/notificador-comparativo.js';

// HU19 · T53 · RH19-44 — Guarda la notificación del reporte comparativo en «notificaciones» (la tabla de HU15; la migración D amplía su CHECK con los cuatro tipos nuevos)
// con la llave de servicio; la app la recibe al instante por Realtime y por la bandeja existente. Si falla (por ejemplo, la migración D aún no está aplicada), NO lanza:
// registra un código sin ids ni textos.
type Registro = Pick<Logger, 'warn'>;

export class SupabaseNotificadorComparativo extends NotificadorComparativo {
  constructor(
    private readonly admin: SupabaseClient,
    private readonly logger: Registro = new Logger(SupabaseNotificadorComparativo.name),
  ) {
    super();
  }

  async notificar(n: NotificacionComparativaNueva): Promise<void> {
    try {
      const { error } = await this.admin.from('notificaciones').insert({
        user_id: n.userId,
        servicio_id: n.servicioId,
        tipo: n.tipo,
        titulo: n.titulo,
        texto: n.texto,
        ruta: n.ruta,
      });
      if (error) this.logger.warn(`NOTIFICACION_COMPARATIVO_NO_CREADA codigo=${codigoDe(error)}`);
    } catch {
      this.logger.warn('NOTIFICACION_COMPARATIVO_NO_CREADA');
    }
  }
}

const codigoDe = (error: unknown) => String((error as { code?: string } | null)?.code ?? 'desconocido').slice(0, 10);
