import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  ClienteParaRecordatorio,
  RecordatorioLavado,
  ServicioCompletado,
} from '../domain/recordatorio.js';

const SIN_SESION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

@Injectable()
export class SupabaseRecordatoriosRepository {
  private readonly logger = new Logger(SupabaseRecordatoriosRepository.name);
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    this.admin = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: SIN_SESION },
    );
  }

  /**
   * Obtiene todos los clientes que tienen activa la preferencia de recibir recordatorios.
   */
  async obtenerClientesActivosParaRecordatorio(): Promise<ClienteParaRecordatorio[]> {
    const { data, error } = await this.admin
      .from('clientes')
      .select('id, user_id, nombre, apellido, correo, recibir_recordatorios_lavado')
      .eq('recibir_recordatorios_lavado', true)
      .not('correo', 'like', '%@anon.lavacarti.local')
      .not('correo', 'like', '%@eliminada.invalid');

    if (error) {
      this.logger.error(`Error consultando clientes activos: ${error.message}`);
      return [];
    }

    return (data || []).map((row) => ({
      id: row.id,
      userId: row.user_id,
      nombre: row.nombre || '',
      apellido: row.apellido || '',
      correo: row.correo || '',
      recibirRecordatoriosLavado: Boolean(row.recibir_recordatorios_lavado),
    }));
  }

  /**
   * Obtiene el historial de servicios completados (estado = 'servicio_finalizado')
   * del cliente, ordenados cronológicamente.
   */
  async obtenerHistorialServiciosFinalizados(clienteId: string): Promise<ServicioCompletado[]> {
    const { data, error } = await this.admin
      .from('servicios')
      .select('id, cliente_id, fecha_hora_recogida, latitud_recogida, longitud_recogida, direccion_recogida, created_at')
      .eq('cliente_id', clienteId)
      .eq('estado', 'servicio_finalizado')
      .order('fecha_hora_recogida', { ascending: true });

    if (error) {
      this.logger.error(`Error consultando servicios finalizados para cliente ${clienteId}: ${error.message}`);
      return [];
    }

    return (data || []).map((s) => ({
      id: s.id,
      clienteId: s.cliente_id,
      fechaHoraRecogida: s.fecha_hora_recogida || s.created_at,
      latitudRecogida: s.latitud_recogida,
      longitudRecogida: s.longitud_recogida,
      direccionRecogida: s.direccion_recogida,
      createdAt: s.created_at,
    }));
  }

  /**
   * Verifica si ya se le envió un recordatorio reciente al cliente para evitar duplicados o spam.
   */
  async existeRecordatorioReciente(
    clienteId: string,
    ultimoServicioId?: string | null,
    diasMinimos = 5,
  ): Promise<boolean> {
    const fechaLimite = new Date();
    fechaLimite.setDate(fechaLimite.getDate() - diasMinimos);

    const { data, error } = await this.admin
      .from('recordatorios_lavado')
      .select('id, ultimo_servicio_id, created_at')
      .eq('cliente_id', clienteId)
      .gte('created_at', fechaLimite.toISOString());

    if (!error && data && data.length > 0) {
      return true;
    }

    if (ultimoServicioId) {
      const { data: porServicio } = await this.admin
        .from('recordatorios_lavado')
        .select('id')
        .eq('cliente_id', clienteId)
        .eq('ultimo_servicio_id', ultimoServicioId)
        .limit(1);

      if (porServicio && porServicio.length > 0) {
        return true;
      }
    }

    return false;
  }

  /**
   * Registra el recordatorio generado en la tabla `recordatorios_lavado`.
   * Gracias a Supabase Realtime, el INSERT emitirá el evento instantáneo a la app móvil.
   */
  async guardarRecordatorio(recordatorio: RecordatorioLavado): Promise<string | null> {
    const { data, error } = await this.admin
      .from('recordatorios_lavado')
      .insert({
        cliente_id: recordatorio.clienteId,
        user_id: recordatorio.userId,
        ultimo_servicio_id: recordatorio.ultimoServicioId ?? null,
        dias_promedio: recordatorio.diasPromedio,
        dias_desde_ultimo_lavado: recordatorio.diasDesdeUltimoLavado,
        clima_descripcion: recordatorio.climaDescripcion,
        titulo: recordatorio.titulo,
        mensaje: recordatorio.mensaje,
        ruta: recordatorio.ruta || '/solicitar',
        leida: Boolean(recordatorio.leida),
        enviado_email: Boolean(recordatorio.enviadoEmail),
      })
      .select('id')
      .single();

    if (error) {
      this.logger.error(`Error guardando recordatorio en base de datos: ${error.message}`);
      return null;
    }

    return data?.id ?? null;
  }

  /**
   * Actualiza el estado de envío de correo en la tabla `recordatorios_lavado`.
   */
  async marcarEmailEnviado(id: string): Promise<void> {
    const { error } = await this.admin
      .from('recordatorios_lavado')
      .update({ enviado_email: true })
      .eq('id', id);

    if (error) {
      this.logger.warn(`No se pudo actualizar enviado_email para recordatorio ${id}: ${error.message}`);
    }
  }

  /**
   * Obtiene los recordatorios de un usuario cliente.
   */
  async obtenerRecordatoriosPorUsuario(userId: string): Promise<RecordatorioLavado[]> {
    const { data, error } = await this.admin
      .from('recordatorios_lavado')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      this.logger.error(`Error listando recordatorios para usuario ${userId}: ${error.message}`);
      return [];
    }

    return (data || []).map((row) => ({
      id: row.id,
      clienteId: row.cliente_id,
      userId: row.user_id,
      ultimoServicioId: row.ultimo_servicio_id,
      diasPromedio: row.dias_promedio,
      diasDesdeUltimoLavado: row.dias_desde_ultimo_lavado,
      climaDescripcion: row.clima_descripcion,
      titulo: row.titulo,
      mensaje: row.mensaje,
      ruta: row.ruta,
      leida: row.leida,
      enviadoEmail: row.enviado_email,
      createdAt: row.created_at,
    }));
  }

  /**
   * Marca como leído un recordatorio de un usuario.
   */
  async marcarLeida(id: string, userId: string): Promise<boolean> {
    const { error } = await this.admin
      .from('recordatorios_lavado')
      .update({ leida: true })
      .eq('id', id)
      .eq('user_id', userId);

    return !error;
  }

  /**
   * Actualiza la preferencia `recibir_recordatorios_lavado` de un cliente.
   * Cuenta como error si la consulta falla o si afecta 0 filas (ej. perfil no encontrado).
   */
  async actualizarPreferencia(userId: string, recibir: boolean): Promise<boolean> {
    const { error, count } = await this.admin
      .from('clientes')
      .update({ recibir_recordatorios_lavado: recibir }, { count: 'exact' })
      .eq('user_id', userId);

    if (error || count === 0) {
      this.logger.error(
        `Error actualizando preferencia para usuario ${userId}: ${error?.message ?? '0 filas afectadas'}`,
      );
      return false;
    }
    return true;
  }

  /**
   * Consulta la preferencia actual `recibir_recordatorios_lavado` de un cliente.
   * Lanza un error si la consulta a la base de datos falla o si no se encuentra el registro del cliente.
   */
  async obtenerPreferencia(userId: string): Promise<boolean> {
    const { data, error } = await this.admin
      .from('clientes')
      .select('recibir_recordatorios_lavado')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error consultando preferencia para usuario ${userId}: ${error.message}`);
      throw new Error(`Error consultando preferencia de recordatorios: ${error.message}`);
    }

    if (!data) {
      this.logger.warn(`No se encontró el registro de cliente para el usuario ${userId}`);
      throw new Error(`No se encontró el perfil de cliente para el usuario ${userId}`);
    }

    return Boolean(data.recibir_recordatorios_lavado);
  }
}

