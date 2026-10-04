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
  async getTiposLavado(accessToken: string): Promise<TipoLavado[]> {
    const { data, error } = await this.nuevoCliente(accessToken)
      .from('tipos_lavado')
      .select('id, nombre, descripcion, precio_base')
      .eq('activo', true)
      .order('precio_base', { ascending: true });

    if (error) {
      // El detalle va al log; al cliente solo un mensaje fijo (sin datos de la base).
      this.logger.error(`No se pudo leer tipos_lavado (código ${error.code ?? 'desconocido'})`);
      throw new InternalServerErrorException('No pudimos cargar los tipos de lavado. Intenta de nuevo');
    }

    return ((data ?? []) as FilaTipoLavado[]).map((fila) => ({
      id: fila.id,
      nombre: fila.nombre,
      descripcion: fila.descripcion,
      precioBase: Number(fila.precio_base),
    }));
  }
}
