import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { ServiciosGateway } from '../application/servicios.gateway.js';
import { TipoLavado } from '../domain/tipo-lavado.js';

const SIN_SESION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

interface FilaTipoLavado {
  id: string;
  nombre: string;
  descripcion: string | null;
  precio_base: number | string;
}

@Injectable()
export class SupabaseServiciosGateway extends ServiciosGateway {
  private readonly logger = new Logger(SupabaseServiciosGateway.name);
  private readonly url: string;
  private readonly publishableKey: string;

  constructor(config: ConfigService) {
    super();
    this.url = config.getOrThrow<string>('SUPABASE_URL');
    this.publishableKey = config.getOrThrow<string>('SUPABASE_PUBLISHABLE_KEY');
  }

  private nuevoCliente(accessToken: string) {
    return createClient(this.url, this.publishableKey, {
      auth: SIN_SESION,
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    });
  }

  // Con el token del usuario: RLS decide qué filas se pueden leer (HU05, design.md DD-4).
  // Solo se devuelven los tipos globales (lavadero_id es nulo) para no contaminar el Flujo Express con paquetes específicos de lavaderos.
  async getTiposLavado(accessToken: string): Promise<TipoLavado[]> {
    const cliente = this.nuevoCliente(accessToken);
    const { data, error } = await cliente
      .from('tipos_lavado')
      .select('id, nombre, descripcion, precio_base, lavadero_id, duracion_minutos')
      .eq('activo', true)
      .order('precio_base', { ascending: true });

    if (error) {
      // Fallback en caso de que alguna columna aún no exista en la base
      const fallback = await cliente
        .from('tipos_lavado')
        .select('id, nombre, descripcion, precio_base')
        .eq('activo', true)
        .order('precio_base', { ascending: true });

      if (fallback.error) {
        this.logger.error(`No se pudo leer tipos_lavado (código ${fallback.error.code ?? 'desconocido'})`);
        throw new InternalServerErrorException('No pudimos cargar los tipos de lavado. Intenta de nuevo');
      }

      return ((fallback.data ?? []) as FilaTipoLavado[]).map((fila) => ({
        id: fila.id,
        nombre: fila.nombre,
        descripcion: fila.descripcion,
        precioBase: Number(fila.precio_base),
        duracionMinutos: 45,
      }));
    }

    return ((data ?? []) as Array<FilaTipoLavado & { lavadero_id?: string | null; duracion_minutos?: number | null }>)
      .filter((fila) => !fila.lavadero_id)
      .map((fila) => ({
        id: fila.id,
        nombre: fila.nombre,
        descripcion: fila.descripcion,
        precioBase: Number(fila.precio_base),
        duracionMinutos: fila.duracion_minutos ? Number(fila.duracion_minutos) : 45,
      }));
  }
}
