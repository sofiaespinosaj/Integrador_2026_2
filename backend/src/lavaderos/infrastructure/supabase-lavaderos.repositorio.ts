import {
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import type { Lavadero, TipoLavadoEstablecimiento } from '../domain/lavadero.entity.js';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';

@Injectable()
export class SupabaseLavaderosRepositorio extends LavaderosRepositorio {
  private readonly logger = new Logger(SupabaseLavaderosRepositorio.name);
  private readonly supabaseUrl: string;
  private readonly supabaseAnonKey: string;

  constructor(config: ConfigService) {
    super();
    this.supabaseUrl = config.getOrThrow<string>('SUPABASE_URL');
    this.supabaseAnonKey = config.getOrThrow<string>('SUPABASE_PUBLISHABLE_KEY');
  }

  private createAuthClient(token: string) {
    // Usamos el header Authorization para delegar las reglas RLS a Supabase.
    // Esto asegura que la petición actúa siempre en nombre del usuario correspondiente.
    const bearerHeader = token ? (token.startsWith('Bearer ') ? token : `Bearer ${token}`) : '';
    return createClient(this.supabaseUrl, this.supabaseAnonKey, {
      global: {
        headers: bearerHeader ? { Authorization: bearerHeader } : {},
      },
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async listarActivos(token: string): Promise<Lavadero[]> {
    const userClient = this.createAuthClient(token);
    const { data, error } = await userClient
      .from('lavaderos')
      .select('id, nombre, direccion, latitud, longitud, telefono, horarios, estado, foto_url, visible_en_catalogo, created_at')
      .eq('estado', 'activo');

    if (error) {
      this.logger.error(`Error consultando lavaderos activos: ${error.message}`);
      throw new InternalServerErrorException('Error al consultar el catálogo de lavaderos.');
    }

    // Filtra lavaderos visibles en el catálogo (excluyendo los que tengan visible_en_catalogo = false)
    return (data || [])
      .filter((row) => row.visible_en_catalogo !== false)
      .map((row) => ({
        id: row.id,
        nombre: row.nombre,
        direccion: row.direccion,
        latitud: row.latitud ? Number(row.latitud) : null,
        longitud: row.longitud ? Number(row.longitud) : null,
        telefono: row.telefono,
        horarios: row.horarios,
        estado: row.estado,
        fotoUrl: row.foto_url ?? null,
        visibleEnCatalogo: row.visible_en_catalogo ?? true,
        createdAt: new Date(row.created_at),
      }));
  }

  async obtenerPorId(id: string, token: string): Promise<Lavadero | null> {
    const userClient = this.createAuthClient(token);
    const { data, error } = await userClient
      .from('lavaderos')
      .select('id, nombre, direccion, latitud, longitud, telefono, horarios, estado, foto_url, visible_en_catalogo, created_at')
      .eq('id', id)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error consultando lavadero ${id}: ${error.message}`);
      throw new InternalServerErrorException('Error al consultar los detalles del lavadero.');
    }

    if (!data) return null;

    return {
      id: data.id,
      nombre: data.nombre,
      direccion: data.direccion,
      latitud: data.latitud ? Number(data.latitud) : null,
      longitud: data.longitud ? Number(data.longitud) : null,
      telefono: data.telefono,
      horarios: data.horarios,
      estado: data.estado,
      fotoUrl: data.foto_url ?? null,
      visibleEnCatalogo: data.visible_en_catalogo ?? true,
      createdAt: new Date(data.created_at),
    };
  }

  async listarTiposPorLavadero(lavaderoId: string, token: string): Promise<TipoLavadoEstablecimiento[]> {
    const userClient = this.createAuthClient(token);
    const { data, error } = await userClient
      .from('tipos_lavado')
      .select('id, nombre, descripcion, precio_base, duracion_minutos, lavadero_id, activo')
      .eq('lavadero_id', lavaderoId)
      .eq('activo', true)
      .order('precio_base', { ascending: true });

    if (error) {
      this.logger.error(`Error consultando tipos de lavado para lavadero ${lavaderoId}: ${error.message}`);
      throw new InternalServerErrorException('Error al consultar los paquetes del lavadero.');
    }

    return (data || []).map((row) => ({
      id: row.id,
      nombre: row.nombre,
      descripcion: row.descripcion ?? '',
      precioBase: Number(row.precio_base),
      duracionMinutos: Number(row.duracion_minutos ?? 45),
      lavaderoId: row.lavadero_id,
      activo: row.activo ?? true,
    }));
  }

  async obtenerPorUsuario(token: string, usuarioId: string): Promise<Lavadero | null> {
    const userClient = this.createAuthClient(token);
    const { data, error } = await userClient
      .from('lavaderos')
      .select('id, nombre, direccion, latitud, longitud, telefono, horarios, estado, foto_url, visible_en_catalogo, usuario_id, nit, created_at')
      .eq('usuario_id', usuarioId)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error consultando lavadero por usuario ${usuarioId}: ${error.message}`);
      throw new InternalServerErrorException('Error al consultar el lavadero del usuario.');
    }

    if (!data) return null;

    return {
      id: data.id,
      nombre: data.nombre,
      direccion: data.direccion,
      latitud: data.latitud ? Number(data.latitud) : null,
      longitud: data.longitud ? Number(data.longitud) : null,
      telefono: data.telefono,
      horarios: data.horarios,
      estado: data.estado,
      fotoUrl: data.foto_url ?? null,
      visibleEnCatalogo: data.visible_en_catalogo ?? true,
      usuarioId: data.usuario_id ?? null,
      nit: data.nit ?? null,
      createdAt: new Date(data.created_at),
    };
  }

  async crear(token: string, datos: Omit<Lavadero, 'id' | 'createdAt'>): Promise<Lavadero> {
    const userClient = this.createAuthClient(token);
    const { data, error } = await userClient
      .from('lavaderos')
      .insert({
        nombre: datos.nombre,
        direccion: datos.direccion,
        latitud: datos.latitud,
        longitud: datos.longitud,
        telefono: datos.telefono,
        horarios: datos.horarios,
        estado: datos.estado,
        foto_url: datos.fotoUrl,
        visible_en_catalogo: datos.visibleEnCatalogo,
        usuario_id: datos.usuarioId,
        nit: datos.nit,
      })
      .select('id, nombre, direccion, latitud, longitud, telefono, horarios, estado, foto_url, visible_en_catalogo, usuario_id, nit, created_at')
      .single();

    if (error) {
      this.logger.error(`Error registrando lavadero: ${error.message}`);
      if (error.code === '23505') {
        throw new ConflictException('Ya existe un lavadero registrado para este usuario.');
      }
      throw new InternalServerErrorException('No se pudo registrar el lavadero.');
    }

    return {
      id: data.id,
      nombre: data.nombre,
      direccion: data.direccion,
      latitud: data.latitud ? Number(data.latitud) : null,
      longitud: data.longitud ? Number(data.longitud) : null,
      telefono: data.telefono,
      horarios: data.horarios,
      estado: data.estado,
      fotoUrl: data.foto_url ?? null,
      visibleEnCatalogo: data.visible_en_catalogo ?? true,
      usuarioId: data.usuario_id ?? null,
      nit: data.nit ?? null,
      createdAt: new Date(data.created_at),
    };
  }

  async actualizarEstado(
    token: string,
    id: string,
    estado: import('../domain/lavadero.entity.js').EstadoLavadero,
    visibleEnCatalogo: boolean,
  ): Promise<Lavadero> {
    const userClient = this.createAuthClient(token);
    const { data, error } = await userClient
      .from('lavaderos')
      .update({
        estado,
        visible_en_catalogo: visibleEnCatalogo,
      })
      .eq('id', id)
      .select('id, nombre, direccion, latitud, longitud, telefono, horarios, estado, foto_url, visible_en_catalogo, usuario_id, nit, created_at')
      .single();

    if (error) {
      this.logger.error(`Error actualizando estado de lavadero ${id}: ${error.message}`);
      if (error.code === 'PGRST116') {
        throw new NotFoundException('No se encontró el lavadero o no tienes permisos para modificarlo.');
      }
      if (error.code === '42501') {
        throw new ForbiddenException('No tienes permisos para modificar este lavadero.');
      }
      throw new InternalServerErrorException('No se pudo actualizar el estado del lavadero.');
    }

    return {
      id: data.id,
      nombre: data.nombre,
      direccion: data.direccion,
      latitud: data.latitud ? Number(data.latitud) : null,
      longitud: data.longitud ? Number(data.longitud) : null,
      telefono: data.telefono,
      horarios: data.horarios,
      estado: data.estado,
      fotoUrl: data.foto_url ?? null,
      visibleEnCatalogo: data.visible_en_catalogo ?? true,
      usuarioId: data.usuario_id ?? null,
      nit: data.nit ?? null,
      createdAt: new Date(data.created_at),
    };
  }

  async crearTipoLavado(
    token: string,
    datos: Omit<TipoLavadoEstablecimiento, 'id'>,
  ): Promise<TipoLavadoEstablecimiento> {
    const userClient = this.createAuthClient(token);
    const { data, error } = await userClient
      .from('tipos_lavado')
      .insert({
        nombre: datos.nombre,
        descripcion: datos.descripcion,
        precio_base: datos.precioBase,
        duracion_minutos: datos.duracionMinutos,
        lavadero_id: datos.lavaderoId,
        activo: datos.activo ?? true,
      })
      .select('id, nombre, descripcion, precio_base, duracion_minutos, lavadero_id, activo')
      .single();

    if (error) {
      this.logger.error(`Error creando paquete de lavado para lavadero ${datos.lavaderoId}: ${error.message}`);
      if (error.code === '42501') {
        throw new ForbiddenException('No tienes permisos para agregar servicios a este lavadero.');
      }
      if (error.code === '23503' || error.code === 'PGRST116') {
        throw new NotFoundException('El lavadero especificado no existe o no tienes permisos.');
      }
      throw new InternalServerErrorException('No se pudo crear el servicio de lavado.');
    }

    return {
      id: data.id,
      nombre: data.nombre,
      descripcion: data.descripcion ?? '',
      precioBase: Number(data.precio_base),
      duracionMinutos: Number(data.duracion_minutos ?? 45),
      lavaderoId: data.lavadero_id,
      activo: data.activo ?? true,
    };
  }
}

