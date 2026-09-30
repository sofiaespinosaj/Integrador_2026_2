import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AceptacionesRepository } from '../application/aceptaciones.repository.js';
import type { Aceptacion, TipoAceptable } from '../domain/documento.js';

const SIN_SESION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

interface Fila {
  tipo: TipoAceptable;
  version: string;
  aceptado_at: string;
}

const aAceptacion = (f: Fila): Aceptacion => ({ tipo: f.tipo, version: f.version, aceptadoAt: f.aceptado_at });

@Injectable()
export class SupabaseAceptacionesRepository extends AceptacionesRepository {
  private readonly url: string;
  private readonly publishableKey: string;
  // Solo para leer aceptaciones desde el servidor (guards y estado); las inserciones usan el token del usuario.
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.url = config.getOrThrow<string>('SUPABASE_URL');
    this.publishableKey = config.getOrThrow<string>('SUPABASE_PUBLISHABLE_KEY');
    this.admin = createClient(this.url, config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: SIN_SESION,
    });
  }

  async deUsuario(userId: string): Promise<Aceptacion[]> {
    const { data, error } = await this.admin
      .from('aceptaciones_politica')
      .select('tipo, version, aceptado_at')
      .eq('user_id', userId);
    if (error) throw new Error(`No se pudieron leer las aceptaciones (${error.code})`);
    return (data as Fila[]).map(aAceptacion);
  }

  async registrar(accessToken: string, userId: string, tipo: TipoAceptable, version: string): Promise<Aceptacion> {
    // Cliente con el token del usuario: la inserción pasa por RLS, que exige la versión activa (DD-4).
    const cliente = createClient(this.url, this.publishableKey, {
      auth: SIN_SESION,
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    });
    // ON CONFLICT DO NOTHING: aceptar dos veces no duplica ni falla (RF-33).
    const { error } = await cliente
      .from('aceptaciones_politica')
      .upsert([{ user_id: userId, tipo, version }], {
        onConflict: 'user_id,tipo,version',
        ignoreDuplicates: true,
      });
    if (error) throw new Error(`No se pudo registrar la aceptación (${error.code})`);

    const { data, error: errorLectura } = await cliente
      .from('aceptaciones_politica')
      .select('tipo, version, aceptado_at')
      .eq('user_id', userId)
      .eq('tipo', tipo)
      .eq('version', version)
      .single();
    if (errorLectura) throw new Error(`No se pudo leer la aceptación registrada (${errorLectura.code})`);
    return aAceptacion(data as Fila);
  }
}
