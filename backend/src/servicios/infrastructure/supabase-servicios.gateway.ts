import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { ServiciosGateway } from '../application/servicios.gateway.js';
import { TipoLavado } from '../domain/tipo-lavado.js';

const SIN_SESION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

@Injectable()
export class SupabaseServiciosGateway extends ServiciosGateway {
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

  async getTiposLavado(accessToken: string): Promise<TipoLavado[]> {
    const { data, error } = await this.nuevoCliente(accessToken)
      .from('tipos_lavado')
      .select('*')
      .eq('activo', true)
      .order('precio_base', { ascending: true });

    if (error) {
      throw new InternalServerErrorException(`Error al obtener catálogo: ${error.message}`);
    }

    return data as TipoLavado[];
  }
}
