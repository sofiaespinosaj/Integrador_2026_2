import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ChatRepositorio } from '../domain/chat.repositorio.js';
import type {
  HistorialChatAdmin,
  Mensaje,
  NotificacionChat,
  NuevoMensajeDatos,
  ServicioChatInfo,
} from '../domain/mensaje.js';

interface FilaMensaje {
  id: string;
  servicio_id: string;
  remitente_id: string;
  contenido: string;
  leido_at: string | null;
  created_at: string;
}

interface FilaServicioConParticipantes {
  id: string;
  estado: string;
  cliente_id: string;
  conductor_id: string | null;
  clientes: { user_id: string; nombre: string; apellido: string; cedula?: string } | { user_id: string; nombre: string; apellido: string; cedula?: string }[] | null;
  conductores: { user_id: string; nombre: string; apellido: string; cedula?: string } | { user_id: string; nombre: string; apellido: string; cedula?: string }[] | null;
}

function desanidar<T>(val: T | T[] | null): T | null {
  if (!val) return null;
  return Array.isArray(val) ? val[0] ?? null : val;
}

@Injectable()
export class SupabaseChatRepositorio implements ChatRepositorio {
  private readonly logger = new Logger(SupabaseChatRepositorio.name);
  private readonly client: SupabaseClient;

  constructor(private readonly config: ConfigService) {
    const url = this.config.getOrThrow<string>('SUPABASE_URL');
    const key = this.config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');
    this.client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async obtenerServicioParaChat(servicioId: string): Promise<ServicioChatInfo | null> {
    const { data, error } = await this.client
      .from('servicios')
      .select('id, estado, cliente_id, conductor_id, clientes(user_id, nombre, apellido), conductores(user_id, nombre, apellido)')
      .eq('id', servicioId)
      .maybeSingle<FilaServicioConParticipantes>();

    if (error || !data) {
      if (error) this.logger.error(`Error al obtener servicio ${servicioId}: ${error.message}`);
      return null;
    }

    const c = desanidar(data.clientes);
    const cond = desanidar(data.conductores);

    return {
      id: data.id,
      estado: data.estado,
      clienteId: data.cliente_id,
      clienteUserId: c?.user_id ?? '',
      clienteNombre: c ? `${c.nombre} ${c.apellido}`.trim() : 'Cliente',
      conductorId: data.conductor_id,
      conductorUserId: cond?.user_id ?? null,
      conductorNombre: cond ? `${cond.nombre} ${cond.apellido}`.trim() : null,
    };
  }

  async listarMensajes(servicioId: string): Promise<Mensaje[]> {
    const servicio = await this.obtenerServicioParaChat(servicioId);
    if (!servicio) return [];

    const { data, error } = await this.client
      .from('mensajes')
      .select('id, servicio_id, remitente_id, contenido, leido_at, created_at')
      .eq('servicio_id', servicioId)
      .order('created_at', { ascending: true });

    if (error || !data) {
      this.logger.error(`Error al listar mensajes del servicio ${servicioId}: ${error?.message}`);
      return [];
    }

    return (data as FilaMensaje[]).map((m) => this.mapearMensaje(m, servicio));
  }

  async guardarMensaje(datos: NuevoMensajeDatos): Promise<Mensaje> {
    const servicio = await this.obtenerServicioParaChat(datos.servicioId);

    const { data, error } = await this.client
      .from('mensajes')
      .insert({
        ...(datos.id ? { id: datos.id } : {}),
        servicio_id: datos.servicioId,
        remitente_id: datos.remitenteId,
        contenido: datos.contenido,
      })
      .select('id, servicio_id, remitente_id, contenido, leido_at, created_at')
      .single<FilaMensaje>();

    if (error || !data) {
      this.logger.error(`Error al guardar mensaje: ${error?.message}`);
      throw new Error(`No se pudo guardar el mensaje: ${error?.message ?? 'error desconocido'}`);
    }

    return this.mapearMensaje(data, servicio);
  }

  async marcarLeidos(servicioId: string, lectorUserId: string): Promise<number> {
    const ahora = new Date().toISOString();
    const { data, error } = await this.client
      .from('mensajes')
      .update({ leido_at: ahora })
      .eq('servicio_id', servicioId)
      .neq('remitente_id', lectorUserId)
      .is('leido_at', null)
      .select('id');

    if (error) {
      this.logger.error(`Error al marcar leídos: ${error.message}`);
      return 0;
    }

    return data?.length ?? 0;
  }

  async obtenerHistorialAdmin(servicioId: string): Promise<HistorialChatAdmin | null> {
    const { data, error } = await this.client
      .from('servicios')
      .select('id, estado, cliente_id, conductor_id, clientes(user_id, nombre, apellido, cedula), conductores(user_id, nombre, apellido, cedula)')
      .eq('id', servicioId)
      .maybeSingle<FilaServicioConParticipantes>();

    if (error || !data) {
      return null;
    }

    const c = desanidar(data.clientes);
    const cond = desanidar(data.conductores);

    const servicioInfo: ServicioChatInfo = {
      id: data.id,
      estado: data.estado,
      clienteId: data.cliente_id,
      clienteUserId: c?.user_id ?? '',
      clienteNombre: c ? `${c.nombre} ${c.apellido}`.trim() : 'Cliente',
      conductorId: data.conductor_id,
      conductorUserId: cond?.user_id ?? null,
      conductorNombre: cond ? `${cond.nombre} ${cond.apellido}`.trim() : null,
    };

    const mensajes = await this.listarMensajes(servicioId);

    return {
      servicioId: data.id,
      estadoServicio: data.estado,
      cliente: {
        id: c?.user_id ?? data.cliente_id,
        nombre: servicioInfo.clienteNombre,
        cedula: c?.cedula,
      },
      conductor: cond
        ? {
            id: cond.user_id,
            nombre: `${cond.nombre} ${cond.apellido}`.trim(),
            cedula: cond.cedula,
          }
        : null,
      mensajes,
    };
  }

  async listarMensajesNoLeidos(userId: string, rolUsuario: string): Promise<NotificacionChat[]> {
    try {
      if (rolUsuario === 'cliente') {
        const { data: cliente, error: errCli } = await this.client
          .from('clientes')
          .select('id')
          .eq('user_id', userId)
          .maybeSingle<{ id: string }>();

        if (errCli || !cliente) return [];

        const { data: servicios, error: errServ } = await this.client
          .from('servicios')
          .select('id, conductor_id, conductores(user_id, nombre, apellido)')
          .eq('cliente_id', cliente.id);

        if (errServ || !servicios || servicios.length === 0) return [];

        const servicioMap = new Map<string, { nombre: string; rol: string }>();
        for (const s of servicios) {
          const cond = desanidar((s as any).conductores);
          const nombre = cond ? `${cond.nombre ?? ''} ${cond.apellido ?? ''}`.trim() : 'Conductor';
          servicioMap.set(s.id, { nombre: nombre || 'Conductor', rol: 'Conductor' });
        }

        const servicioIds = Array.from(servicioMap.keys());
        const { data: mensajes, error: errMsg } = await this.client
          .from('mensajes')
          .select('id, servicio_id, remitente_id, contenido, created_at')
          .in('servicio_id', servicioIds)
          .neq('remitente_id', userId)
          .is('leido_at', null)
          .order('created_at', { ascending: false });

        if (errMsg || !mensajes) return [];

        return mensajes.map((m: any) => {
          const info = servicioMap.get(m.servicio_id) || { nombre: 'Conductor', rol: 'Conductor' };
          return {
            id: m.id,
            servicioId: m.servicio_id,
            remitenteId: m.remitente_id,
            remitenteNombre: info.nombre,
            remitenteRol: info.rol,
            contenido: m.contenido,
            creadoAt: m.created_at,
          };
        });
      } else if (rolUsuario === 'conductor') {
        const { data: conductor, error: errCond } = await this.client
          .from('conductores')
          .select('id')
          .eq('user_id', userId)
          .maybeSingle<{ id: string }>();

        if (errCond || !conductor) return [];

        const { data: servicios, error: errServ } = await this.client
          .from('servicios')
          .select('id, cliente_id, clientes(user_id, nombre, apellido)')
          .eq('conductor_id', conductor.id);

        if (errServ || !servicios || servicios.length === 0) return [];

        const servicioMap = new Map<string, { nombre: string; rol: string }>();
        for (const s of servicios) {
          const cli = desanidar((s as any).clientes);
          const nombre = cli ? `${cli.nombre ?? ''} ${cli.apellido ?? ''}`.trim() : 'Cliente';
          servicioMap.set(s.id, { nombre: nombre || 'Cliente', rol: 'Cliente' });
        }

        const servicioIds = Array.from(servicioMap.keys());
        const { data: mensajes, error: errMsg } = await this.client
          .from('mensajes')
          .select('id, servicio_id, remitente_id, contenido, created_at')
          .in('servicio_id', servicioIds)
          .neq('remitente_id', userId)
          .is('leido_at', null)
          .order('created_at', { ascending: false });

        if (errMsg || !mensajes) return [];

        return mensajes.map((m: any) => {
          const info = servicioMap.get(m.servicio_id) || { nombre: 'Cliente', rol: 'Cliente' };
          return {
            id: m.id,
            servicioId: m.servicio_id,
            remitenteId: m.remitente_id,
            remitenteNombre: info.nombre,
            remitenteRol: info.rol,
            contenido: m.contenido,
            creadoAt: m.created_at,
          };
        });
      }

      return [];
    } catch (e: any) {
      this.logger.error(`Error al listar mensajes no leídos para ${userId}: ${e?.message}`);
      return [];
    }
  }

  private mapearMensaje(fila: FilaMensaje, servicio: ServicioChatInfo | null): Mensaje {
    let remitenteNombre = 'Usuario';
    let remitenteRol: 'cliente' | 'conductor' | 'admin' = 'cliente';

    if (servicio) {
      if (fila.remitente_id === servicio.clienteUserId) {
        remitenteNombre = servicio.clienteNombre;
        remitenteRol = 'cliente';
      } else if (fila.remitente_id === servicio.conductorUserId) {
        remitenteNombre = servicio.conductorNombre ?? 'Conductor';
        remitenteRol = 'conductor';
      } else {
        remitenteNombre = 'Administrador';
        remitenteRol = 'admin';
      }
    }

    return {
      id: fila.id,
      servicioId: fila.servicio_id,
      remitenteId: fila.remitente_id,
      remitenteNombre,
      remitenteRol,
      contenido: fila.contenido,
      leidoAt: fila.leido_at,
      createdAt: fila.created_at,
    };
  }
}
