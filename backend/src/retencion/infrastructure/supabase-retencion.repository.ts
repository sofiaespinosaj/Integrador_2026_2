import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { RetencionRepository, type MarcaRetencion, type VerificacionVencida } from '../application/retencion.repository.js';

const SIN_SESION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const BUCKET_IDENTIDAD = 'identidad';

// Tarea de sistema: usa la service role key (solo en el backend).
@Injectable()
export class SupabaseRetencionRepository extends RetencionRepository {
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: SIN_SESION },
    );
  }

  async vencidas(corte: Date): Promise<VerificacionVencida[]> {
    const { data, error } = await this.admin
      .from('verificaciones_rostro')
      .select('id, user_id, didit_session_id')
      .lte('created_at', corte.toISOString())
      .is('fotos_eliminadas_at', null);
    if (error) throw new Error(`No se pudieron leer las verificaciones vencidas (${error.code})`);
    return (data as { id: string; user_id: string; didit_session_id: string | null }[]).map((f) => ({
      id: f.id,
      userId: f.user_id,
      diditSessionId: f.didit_session_id,
    }));
  }

  async borrarFotoVerificacion(id: string): Promise<void> {
    // foto_path no admite null: queda vacía.
    const { error } = await this.admin.from('verificaciones_rostro').update({ foto_path: '' }).eq('id', id);
    if (error) throw new Error(`No se pudo borrar la foto de la verificación (${error.code})`);
  }

  async borrarFotosPerfil(userId: string, corte: Date): Promise<void> {
    for (const tabla of ['clientes', 'conductores']) {
      const { error } = await this.admin
        .from(tabla)
        .update({ foto_cedula_url: null, reconocimiento_facial_url: null })
        .eq('user_id', userId)
        .or(`rostro_verificado_at.is.null,rostro_verificado_at.lte.${corte.toISOString()}`);
      if (error) throw new Error(`No se pudieron borrar las fotos de ${tabla} (${error.code})`);
    }
  }

  async borrarArchivosIdentidad(userId: string): Promise<number> {
    const storage = this.admin.storage.from(BUCKET_IDENTIDAD);
    const { data, error } = await storage.list(userId);
    if (error) throw new Error(`No se pudo listar ${BUCKET_IDENTIDAD}/ (${error.name})`);
    // Los elementos sin id son carpetas.
    const rutas = (data ?? []).filter((o) => o.id).map((o) => `${userId}/${o.name}`);
    if (rutas.length === 0) return 0;
    const { error: errorBorrado } = await storage.remove(rutas);
    if (errorBorrado) throw new Error(`No se pudieron borrar archivos de ${BUCKET_IDENTIDAD}/ (${errorBorrado.name})`);
    return rutas.length;
  }

  async marcar(id: string, marca: MarcaRetencion): Promise<void> {
    const cambios: Record<string, string | null> = {};
    if (marca.fotosEliminadasAt) cambios.fotos_eliminadas_at = marca.fotosEliminadasAt.toISOString();
    if (marca.borradoDiditAt) cambios.borrado_didit_at = marca.borradoDiditAt.toISOString();
    if (marca.borradoError !== undefined) cambios.borrado_error = marca.borradoError;
    const { error } = await this.admin.from('verificaciones_rostro').update(cambios).eq('id', id);
    if (error) throw new Error(`No se pudo registrar el borrado (${error.code})`);
  }
}
