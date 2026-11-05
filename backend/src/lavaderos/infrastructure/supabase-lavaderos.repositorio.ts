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
import type {
  EstadoLavadero,
  Lavadero,
  ServicioLavaderoOperativo,
  TipoLavadoEstablecimiento,
} from '../domain/lavadero.entity.js';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';

@Injectable()
export class SupabaseLavaderosRepositorio extends LavaderosRepositorio {
  private readonly logger = new Logger(SupabaseLavaderosRepositorio.name);
  private readonly supabaseUrl: string;
  private readonly supabaseAnonKey: string;
  private readonly supabaseServiceRoleKey?: string;

  constructor(config: ConfigService) {
    super();
    this.supabaseUrl = config.getOrThrow<string>('SUPABASE_URL');
    this.supabaseAnonKey = config.getOrThrow<string>('SUPABASE_PUBLISHABLE_KEY');
    this.supabaseServiceRoleKey = config.get<string>('SUPABASE_SERVICE_ROLE_KEY');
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

  private mapearFilaALavadero(data: any): Lavadero {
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
      .map((row) => this.mapearFilaALavadero(row));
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
    return this.mapearFilaALavadero(data);
  }

  async obtenerPropietario(id: string, token: string): Promise<{ usuarioId: string } | null> {
    const userClient = this.createAuthClient(token);
    const { data, error } = await userClient
      .from('lavaderos')
      .select('usuario_id')
      .eq('id', id)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error consultando propietario del lavadero ${id}: ${error.message}`);
      throw new InternalServerErrorException('Error al consultar propietario del lavadero.');
    }

    if (!data || !data.usuario_id) return null;
    return { usuarioId: data.usuario_id };
  }

  async listarTiposPorLavadero(
    lavaderoId: string,
    token: string,
    soloActivos = true,
  ): Promise<TipoLavadoEstablecimiento[]> {
    const userClient = this.createAuthClient(token);
    let query = userClient
      .from('tipos_lavado')
      .select('id, nombre, descripcion, precio_base, duracion_minutos, lavadero_id, activo')
      .eq('lavadero_id', lavaderoId);

    if (soloActivos) {
      query = query.eq('activo', true);
    }

    const { data, error } = await query.order('precio_base', { ascending: true });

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
    return this.mapearFilaALavadero(data);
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

    return this.mapearFilaALavadero(data);
  }

  async actualizarEstado(
    token: string,
    id: string,
    estado: EstadoLavadero,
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

    return this.mapearFilaALavadero(data);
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

  async actualizar(
    token: string,
    id: string,
    datos: Partial<Omit<Lavadero, 'id' | 'createdAt'>>,
  ): Promise<Lavadero> {
    const userClient = this.createAuthClient(token);
    const campos: Record<string, unknown> = {};
    if (datos.nombre !== undefined) campos.nombre = datos.nombre;
    if (datos.nit !== undefined) campos.nit = datos.nit;
    if (datos.telefono !== undefined) campos.telefono = datos.telefono;
    if (datos.horarios !== undefined) campos.horarios = datos.horarios;
    if (datos.direccion !== undefined) campos.direccion = datos.direccion;
    if (datos.latitud !== undefined) campos.latitud = datos.latitud;
    if (datos.longitud !== undefined) campos.longitud = datos.longitud;
    if (datos.fotoUrl !== undefined) campos.foto_url = datos.fotoUrl;
    if (datos.estado !== undefined) campos.estado = datos.estado;
    if (datos.visibleEnCatalogo !== undefined) campos.visible_en_catalogo = datos.visibleEnCatalogo;

    const { data, error } = await userClient
      .from('lavaderos')
      .update(campos)
      .eq('id', id)
      .select('id, nombre, direccion, latitud, longitud, telefono, horarios, estado, foto_url, visible_en_catalogo, usuario_id, nit, created_at')
      .single();

    if (error) {
      this.logger.error(`Error actualizando lavadero ${id}: ${error.message}`);
      if (error.code === 'PGRST116') {
        throw new NotFoundException('No se encontró el lavadero o no tienes permisos para modificarlo.');
      }
      if (error.code === '42501') {
        throw new ForbiddenException('No tienes permisos para modificar este lavadero.');
      }
      throw new InternalServerErrorException('No se pudo actualizar la información del lavadero.');
    }

    return this.mapearFilaALavadero(data);
  }

  async actualizarTipoLavado(
    token: string,
    lavaderoId: string,
    tipoId: string,
    datos: Partial<Omit<TipoLavadoEstablecimiento, 'id' | 'lavaderoId'>>,
  ): Promise<TipoLavadoEstablecimiento> {
    const userClient = this.createAuthClient(token);
    const campos: Record<string, unknown> = {};
    if (datos.nombre !== undefined) campos.nombre = datos.nombre;
    if (datos.descripcion !== undefined) campos.descripcion = datos.descripcion;
    if (datos.precioBase !== undefined) campos.precio_base = datos.precioBase;
    if (datos.duracionMinutos !== undefined) campos.duracion_minutos = datos.duracionMinutos;
    if (datos.activo !== undefined) campos.activo = datos.activo;

    const { data, error } = await userClient
      .from('tipos_lavado')
      .update(campos)
      .eq('id', tipoId)
      .eq('lavadero_id', lavaderoId)
      .select('id, nombre, descripcion, precio_base, duracion_minutos, lavadero_id, activo')
      .single();

    if (error) {
      this.logger.error(`Error actualizando paquete de lavado ${tipoId}: ${error.message}`);
      if (error.code === 'PGRST116') {
        throw new NotFoundException('El servicio no existe o no tienes permisos para modificarlo.');
      }
      if (error.code === '42501') {
        throw new ForbiddenException('No tienes permisos para modificar este servicio.');
      }
      throw new InternalServerErrorException('No se pudo actualizar el servicio.');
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

  async eliminarTipoLavado(token: string, lavaderoId: string, tipoId: string): Promise<void> {
    const userClient = this.createAuthClient(token);
    const { error } = await userClient
      .from('tipos_lavado')
      .delete()
      .eq('id', tipoId)
      .eq('lavadero_id', lavaderoId);

    if (error) {
      this.logger.error(`Error eliminando paquete de lavado ${tipoId}: ${error.message}`);
      if (error.code === '42501') {
        throw new ForbiddenException('No tienes permisos para eliminar este servicio.');
      }
      throw new InternalServerErrorException('No se pudo eliminar el servicio.');
    }
  }

  async listarServicios(
    token: string,
    lavaderoId: string,
    filtro: 'activos' | 'historial',
  ): Promise<ServicioLavaderoOperativo[]> {
    const client = this.supabaseServiceRoleKey
      ? createClient(this.supabaseUrl, this.supabaseServiceRoleKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : this.createAuthClient(token);

    let query = client
      .from('servicios')
      .select('id, estado, fecha_hora_recogida, precio, vehiculos(placa, marca, linea), tipos_lavado(id, nombre), liquidaciones_servicio(monto_total, porcentaje_lavadero, monto_neto_lavadero, estado_pago_lavadero)')
      .eq('lavadero_id', lavaderoId);

    if (filtro === 'historial') {
      query = query.eq('estado', 'servicio_finalizado').order('fecha_hora_recogida', { ascending: false });
    } else {
      query = query.not('estado', 'in', '(servicio_finalizado,cancelado)').order('fecha_hora_recogida', { ascending: true });
    }

    const { data, error } = await query;
    if (error) {
      this.logger.error(`Error listando servicios para lavadero ${lavaderoId}: ${error.message}`);
      throw new InternalServerErrorException('Error al consultar los servicios del lavadero.');
    }

    return (data || []).map((row: any) => {
      const vehiculo = Array.isArray(row.vehiculos) ? row.vehiculos[0] : row.vehiculos;
      const tipo = Array.isArray(row.tipos_lavado) ? row.tipos_lavado[0] : row.tipos_lavado;
      const liq = Array.isArray(row.liquidaciones_servicio)
        ? row.liquidaciones_servicio[0]
        : row.liquidaciones_servicio;

      let gananciaLavadero;
      if (liq) {
        gananciaLavadero = {
          porcentaje: Number(liq.porcentaje_lavadero ?? 40),
          monto: Number(liq.monto_neto_lavadero ?? (Number(row.precio || 0) * 0.4)),
          estadoPago: liq.estado_pago_lavadero ?? 'pendiente',
        };
      } else if (row.precio) {
        gananciaLavadero = {
          porcentaje: 40,
          monto: Math.round(Number(row.precio) * 0.4),
          estadoPago: 'pendiente',
        };
      }

      return {
        id: row.id,
        placaVehiculo: vehiculo?.placa ?? 'N/A',
        vehiculo: vehiculo
          ? {
              placa: vehiculo.placa,
              marca: vehiculo.marca,
              linea: vehiculo.linea,
            }
          : undefined,
        fechaHora: row.fecha_hora_recogida ? new Date(row.fecha_hora_recogida).toISOString() : '',
        tipoLavado: {
          id: tipo?.id ?? '',
          nombre: tipo?.nombre ?? 'Lavado',
        },
        estado: row.estado,
        precio: Number(row.precio ?? 0),
        gananciaLavadero,
      };
    });
  }
}

