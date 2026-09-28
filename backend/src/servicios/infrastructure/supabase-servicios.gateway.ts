import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { ServiciosGateway } from '../application/servicios.gateway.js';
import { TipoLavado } from '../domain/tipo-lavado.js';
import { Vehiculo } from '../domain/vehiculo.js';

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

  async getVehiculos(accessToken: string, userId: string): Promise<Vehiculo[]> {
    const supabase = this.nuevoCliente(accessToken);

    // 1. Primero buscamos el ID interno del cliente usando el ID de autenticación (userId)
    const { data: cliente, error: errorCliente } = await supabase
      .from('clientes')
      .select('id')
      .eq('user_id', userId)
      .single();

    if (errorCliente || !cliente) {
      throw new InternalServerErrorException(`Error al obtener el perfil del cliente: ${errorCliente?.message}`);
    }

    // 2. Ahora sí buscamos los vehículos usando el ID interno correcto (cliente.id)
    const { data, error } = await supabase
      .from('vehiculos')
      .select('*')
      .eq('cliente_id', cliente.id);

    if (error) {
      throw new InternalServerErrorException(`Error al obtener vehículos: ${error.message}`);
    }

    return data as Vehiculo[];
  }
}
