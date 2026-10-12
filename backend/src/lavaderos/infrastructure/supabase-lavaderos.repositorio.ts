import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import type { Lavadero } from '../domain/lavadero.entity.js';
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
      .select('*')
      .eq('estado', 'activo');

    if (error) {
      this.logger.error(`Error consultando lavaderos activos: ${error.message}`);
      throw new InternalServerErrorException('Error al consultar el catálogo de lavaderos.');
    }

    return (data || []).map((row) => ({
      id: row.id,
      nombre: row.nombre,
      direccion: row.direccion,
      latitud: row.latitud ? Number(row.latitud) : null,
      longitud: row.longitud ? Number(row.longitud) : null,
      telefono: row.telefono,
      horarios: row.horarios,
      estado: row.estado,
      createdAt: new Date(row.created_at),
    }));
  }

  async obtenerPorId(id: string, token: string): Promise<Lavadero | null> {
    const userClient = this.createAuthClient(token);
    const { data, error } = await userClient
      .from('lavaderos')
      .select('*')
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
      createdAt: new Date(data.created_at),
    };
  }
}
