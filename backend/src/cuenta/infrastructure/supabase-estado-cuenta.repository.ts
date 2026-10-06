import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { EstadoCuentaRepository } from '../application/estado-cuenta.repository.js';
import { ESTADOS_CUENTA, type EstadoCuenta, type FilaEstadoCuenta } from '../domain/estado-cuenta.js';

const SIN_SESION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

// Lectura de estado_cuenta con la llave de servicio (la tabla no tiene políticas para usuarios, RNF-11).
@Injectable()
export class SupabaseEstadoCuentaRepository extends EstadoCuentaRepository {
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: SIN_SESION },
    );
  }

  async estadoDe(userId: string): Promise<FilaEstadoCuenta | null> {
    const { data, error } = await this.admin
      .from('estado_cuenta')
      .select('estado, biometria_revocada_at, biometria_reaceptada_at')
      .eq('user_id', userId)
      .maybeSingle();
    // Solo el código del error: nunca el mensaje ni el id.
    if (error) throw new Error(`No se pudo leer el estado de la cuenta (${error.code ?? 'sin código'})`);
    if (!data) return null;
    const fila = data as { estado: string; biometria_revocada_at: string | null; biometria_reaceptada_at: string | null };
    if (!(ESTADOS_CUENTA as readonly string[]).includes(fila.estado)) {
      throw new Error('El estado de la cuenta tiene un valor desconocido');
    }
    return {
      estado: fila.estado as EstadoCuenta,
      biometriaRevocadaAt: fila.biometria_revocada_at,
      biometriaReaceptadaAt: fila.biometria_reaceptada_at,
    };
  }
}
