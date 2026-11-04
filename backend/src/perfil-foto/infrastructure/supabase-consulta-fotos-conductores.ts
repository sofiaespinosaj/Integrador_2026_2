import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ConsultaFotosConductores } from '../application/puertos.js';
import { crearClienteAdmin } from './cliente-admin.js';

// Tamaño de lote para los `in (...)`: evita URLs enormes cuando hay muchos conductores disponibles.
const LOTE = 100;

// HU44 · RF-15 — Qué conductores tienen foto, con la llave de servicio. Solo lee ids; ni rutas ni URLs. Un error de la base sale como Error
// genérico (el código se registra, el texto no).
@Injectable()
export class SupabaseConsultaFotosConductores extends ConsultaFotosConductores {
  private readonly logger = new Logger(SupabaseConsultaFotosConductores.name);
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = crearClienteAdmin(config);
  }

  async userTieneFoto(userId: string): Promise<boolean> {
    const { data, error } = await this.admin.from('fotos_perfil').select('user_id').eq('user_id', userId).maybeSingle();
    if (error) throw this.fallo('userTieneFoto', error);
    return data !== null;
  }

  async conductoresConFoto(conductorIds: string[]): Promise<Set<string>> {
    const conFoto = new Set<string>();
    for (let i = 0; i < conductorIds.length; i += LOTE) {
      const lote = conductorIds.slice(i, i + LOTE);
      const { data: conductores, error } = await this.admin.from('conductores').select('id, user_id').in('id', lote);
      if (error) throw this.fallo('conductoresConFoto', error);
      const filas = (conductores ?? []) as Array<{ id: string; user_id: string }>;
      if (filas.length === 0) continue;
      const { data: fotos, error: errorFotos } = await this.admin
        .from('fotos_perfil')
        .select('user_id')
        .in(
          'user_id',
          filas.map((f) => f.user_id),
        );
      if (errorFotos) throw this.fallo('conductoresConFoto', errorFotos);
      const usuarios = new Set(((fotos ?? []) as Array<{ user_id: string }>).map((f) => f.user_id));
      for (const f of filas) if (usuarios.has(f.user_id)) conFoto.add(f.id);
    }
    return conFoto;
  }

  private fallo(operacion: string, error: unknown): Error {
    const codigo = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
    this.logger.error(`Foto obligatoria del conductor: ${operacion} falló (código ${typeof codigo === 'string' ? codigo : 'sin código'})`);
    return new Error('No se pudo comprobar la foto del conductor');
  }
}
