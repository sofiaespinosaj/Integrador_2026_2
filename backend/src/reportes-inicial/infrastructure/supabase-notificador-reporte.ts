import { Logger } from '@nestjs/common';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BandejaNotificaciones, NotificadorReporte, type NotificacionGuardada, type NotificacionNueva } from '../application/notificador-reporte.js';
import type { TipoNotificacion } from '../domain/notificaciones.js';

// HU15 · D13 · RH15-81 — Guarda la notificación en «notificaciones» (migración E) con la llave de servicio; la app la recibe al instante por Realtime. Si falla
// (por ejemplo, la migración E aún no está aplicada), NO lanza: registra un código sin ids ni textos. También es la BANDEJA del usuario (listar y marcar leída).
type Registro = Pick<Logger, 'warn'>;

export class SupabaseNotificadorReporte extends NotificadorReporte implements BandejaNotificaciones {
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
      if (error) this.logger.warn(`NOTIFICACION_NO_CREADA codigo=${codigoDe(error)}`);
    } catch {
      this.logger.warn('NOTIFICACION_NO_CREADA');
    }
  }

  async listar(userId: string, limite: number): Promise<NotificacionGuardada[]> {
    const { data, error } = await this.admin
      .from('notificaciones')
      .select('id, servicio_id, tipo, titulo, texto, ruta, leida_at, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limite);
    if (error) {
      this.logger.warn(`NOTIFICACIONES_NO_LEIDAS codigo=${codigoDe(error)}`);
      return [];
    }
    return (Array.isArray(data) ? (data as Record<string, unknown>[]) : []).map((f) => ({
      id: String(f.id),
      servicioId: String(f.servicio_id),
      tipo: f.tipo as TipoNotificacion,
      titulo: String(f.titulo),
      texto: String(f.texto),
      ruta: String(f.ruta),
      leida: f.leida_at !== null && f.leida_at !== undefined,
      creadaAt: String(f.created_at),
    }));
  }

  async marcarLeida(userId: string, id: string): Promise<boolean> {
    // La hora real la pone el trigger de la base; «now» solo indica «leída».
    const { data, error } = await this.admin.from('notificaciones').update({ leida_at: 'now' }).eq('id', id).eq('user_id', userId).select('id');
    if (error) {
      this.logger.warn(`NOTIFICACION_NO_MARCADA codigo=${codigoDe(error)}`);
      return false;
    }
    return Array.isArray(data) && data.length > 0;
  }
}

const codigoDe = (error: unknown) => String((error as { code?: string } | null)?.code ?? 'desconocido').slice(0, 10);
