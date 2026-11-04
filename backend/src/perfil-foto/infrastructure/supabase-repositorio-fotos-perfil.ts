import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SupabaseClient } from '@supabase/supabase-js';
import { RepositorioFotosPerfil, type FilaFotoPerfil } from '../application/puertos.js';
import { ErrorFotoPerfil } from '../domain/errores-foto-perfil.js';
import { esRolConFoto, type RolConFoto } from '../domain/reglas-foto-perfil.js';
import { crearClienteAdmin } from './cliente-admin.js';

// HU44 · T-06 — Tabla `fotos_perfil` con la llave de servicio (la tabla no es accesible para anon/authenticated). Solo guarda la RUTA.
// Un error de la base sale como 503 genérico: ni el texto de la base ni la ruta llegan a la respuesta ni al registro.
@Injectable()
export class SupabaseRepositorioFotosPerfil extends RepositorioFotosPerfil {
  private readonly logger = new Logger(SupabaseRepositorioFotosPerfil.name);
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = crearClienteAdmin(config);
  }

  async obtener(userId: string): Promise<FilaFotoPerfil | null> {
    const { data, error } = await this.admin.from('fotos_perfil').select('ruta, rol').eq('user_id', userId).maybeSingle();
    if (error) throw this.fallo('obtener', error);
    if (!data) return null;
    const fila = data as { ruta?: unknown; rol?: unknown };
    if (typeof fila.ruta !== 'string' || typeof fila.rol !== 'string' || !esRolConFoto(fila.rol)) return null;
    return { ruta: fila.ruta, rol: fila.rol };
  }

  async guardar(userId: string, rol: RolConFoto, ruta: string): Promise<void> {
    const { error } = await this.admin
      .from('fotos_perfil')
      .upsert({ user_id: userId, rol, ruta, actualizada_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) throw this.fallo('guardar', error);
  }

  async quitar(userId: string): Promise<void> {
    const { error } = await this.admin.from('fotos_perfil').delete().eq('user_id', userId);
    if (error) throw this.fallo('quitar', error);
  }

  private fallo(operacion: string, error: unknown): ErrorFotoPerfil {
    const codigo = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
    this.logger.error(`Fotos de perfil: ${operacion} falló (código ${typeof codigo === 'string' ? codigo : 'sin código'})`);
    return new ErrorFotoPerfil('ALMACENAMIENTO_NO_DISPONIBLE');
  }
}
