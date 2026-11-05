import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PerfilDeUsuario } from '../application/puertos.js';
import { ErrorFotoPerfil } from '../domain/errores-foto-perfil.js';
import type { RolConFoto } from '../domain/reglas-foto-perfil.js';
import { crearClienteAdmin } from './cliente-admin.js';

// HU44 · T-06 — ¿Existe la fila de perfil de este usuario en `clientes` o `conductores` según su rol? Solo lee `id`.
@Injectable()
export class SupabasePerfilDeUsuario extends PerfilDeUsuario {
  private readonly logger = new Logger(SupabasePerfilDeUsuario.name);
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = crearClienteAdmin(config);
  }

  async existe(userId: string, rol: RolConFoto): Promise<boolean> {
    const tabla = rol === 'cliente' ? 'clientes' : 'conductores';
    const { data, error } = await this.admin.from(tabla).select('id').eq('user_id', userId).maybeSingle();
    if (error) {
      const codigo = (error as { code?: unknown }).code;
      this.logger.error(`Perfil de usuario: consulta falló (código ${typeof codigo === 'string' ? codigo : 'sin código'})`);
      throw new ErrorFotoPerfil('ALMACENAMIENTO_NO_DISPONIBLE');
    }
    return data !== null && data !== undefined;
  }
}
