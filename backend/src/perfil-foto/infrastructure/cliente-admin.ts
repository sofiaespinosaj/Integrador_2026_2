import type { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// HU44 · T-06 — Cliente de Supabase con la LLAVE DE SERVICIO (solo existe en el backend), igual que el resto del proyecto.
export function crearClienteAdmin(config: ConfigService): SupabaseClient {
  return createClient(config.getOrThrow<string>('SUPABASE_URL'), config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
