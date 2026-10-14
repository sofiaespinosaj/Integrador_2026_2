import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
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
      .select('id, nombre, descripcion, precio_base, duracion_minutos, lavadero_id')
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
    }));
  }
}
