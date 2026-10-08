import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { TrazabilidadRepositorio } from '../application/trazabilidad.repositorio.js';
import { esEstadoServicio } from '../domain/matriz-transiciones.js';
import type { EventoTraza, EventoTrazaAdmin, TrazaAdminGuardada, TrazaGuardada } from '../domain/trazabilidad.js';

// Lee con la llave de servicio SOLO las columnas necesarias: nada de dirección, conductor, actor ni motivo. Los errores
// llevan solo el código de la base. Una fila con un estado que el enum no conoce se descarta (no se inventa).
@Injectable()
export class SupabaseTrazabilidadRepositorio extends TrazabilidadRepositorio {
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }

  async leerDelCliente(servicioId: string, clienteId: string): Promise<TrazaGuardada | null> {
    const servicio = await this.admin
      .from('servicios')
      .select('estado')
      .eq('id', servicioId)
      .eq('cliente_id', clienteId)
      .maybeSingle();
    if (servicio.error) throw new Error(`No se pudo leer el servicio (${servicio.error.code ?? 'desconocido'})`);
    const estado = (servicio.data as { estado?: unknown } | null)?.estado;
    if (!servicio.data || !esEstadoServicio(estado)) return null;

    const historial = await this.admin
      .from('historial_estados')
      .select('id, estado, created_at')
      .eq('servicio_id', servicioId);
    if (historial.error) throw new Error(`No se pudo leer el historial (${historial.error.code ?? 'desconocido'})`);

    const eventos: EventoTraza[] = [];
    for (const fila of (historial.data ?? []) as { id: string; estado: unknown; created_at: string }[]) {
      if (esEstadoServicio(fila.estado)) eventos.push({ id: fila.id, estado: fila.estado, createdAt: fila.created_at });
    }
    return { estado, eventos };
  }

  async leerParaAdmin(servicioId: string): Promise<TrazaAdminGuardada | null> {
    const servicio = await this.admin.from('servicios').select('estado').eq('id', servicioId).maybeSingle();
    if (servicio.error) throw new Error(`No se pudo leer el servicio (${servicio.error.code ?? 'desconocido'})`);
    const estado = (servicio.data as { estado?: unknown } | null)?.estado;
    if (!servicio.data || !esEstadoServicio(estado)) return null;

    const historial = await this.admin
      .from('historial_estados')
      .select('id, estado, created_at, actor, rol, motivo')
      .eq('servicio_id', servicioId);
    if (historial.error) throw new Error(`No se pudo leer el historial (${historial.error.code ?? 'desconocido'})`);

    const eventos: EventoTrazaAdmin[] = [];
    for (const fila of (historial.data ?? []) as {
      id: string;
      estado: unknown;
      created_at: string;
      actor: string | null;
      rol: string | null;
      motivo: string | null;
    }[]) {
      if (!esEstadoServicio(fila.estado)) continue;
      eventos.push({
        id: fila.id,
        estado: fila.estado,
        createdAt: fila.created_at,
        actor: fila.actor ?? null,
        rol: fila.rol ?? null,
        motivo: fila.motivo ?? null,
      });
    }
    return { estado, eventos };
  }
}
