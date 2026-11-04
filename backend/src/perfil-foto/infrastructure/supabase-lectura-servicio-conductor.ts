import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LecturaServicioConductor } from '../application/puertos.js';
import type { ResultadoLecturaServicio } from '../domain/conductor-asignado.js';
import { ErrorFotoPerfil } from '../domain/errores-foto-perfil.js';
import { crearClienteAdmin } from './cliente-admin.js';

// HU44 · T-16 — Lectura del servicio de un cliente y de su conductor con la llave de servicio, SOLO lectura. La pertenencia se comprueba
// aquí: cliente por user_id del token → servicio con ese id Y ese cliente_id → conductor del servicio. Un error de la base sale como
// 503 genérico (nunca el texto de la base ni ids en el registro).
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class SupabaseLecturaServicioConductor extends LecturaServicioConductor {
  private readonly logger = new Logger(SupabaseLecturaServicioConductor.name);
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = crearClienteAdmin(config);
  }

  async buscar(servicioId: string, userId: string): Promise<ResultadoLecturaServicio> {
    if (!ID.test(servicioId)) return { tipo: 'no_encontrado' };

    const cliente = await this.admin.from('clientes').select('id').eq('user_id', userId).maybeSingle();
    if (cliente.error) throw this.fallo('cliente', cliente.error);
    const clienteId = (cliente.data as { id?: unknown } | null)?.id;
    if (typeof clienteId !== 'string') return { tipo: 'sin_perfil' };

    const servicio = await this.admin.from('servicios').select('estado, conductor_id').eq('id', servicioId).eq('cliente_id', clienteId).maybeSingle();
    if (servicio.error) throw this.fallo('servicio', servicio.error);
    const s = servicio.data as { estado?: unknown; conductor_id?: unknown } | null;
    if (!s || typeof s.estado !== 'string' || typeof s.conductor_id !== 'string') return { tipo: 'no_encontrado' };

    const conductor = await this.admin
      .from('conductores')
      .select('user_id, nombre, apellido, estado_verificacion, rostro_verificado')
      .eq('id', s.conductor_id)
      .maybeSingle();
    if (conductor.error) throw this.fallo('conductor', conductor.error);
    const c = conductor.data as Record<string, unknown> | null;
    if (!c) return { tipo: 'no_encontrado' };

    return {
      tipo: 'ok',
      estado: s.estado,
      conductor: {
        conductorId: s.conductor_id,
        userId: typeof c.user_id === 'string' ? c.user_id : null,
        nombre: typeof c.nombre === 'string' ? c.nombre : null,
        apellido: typeof c.apellido === 'string' ? c.apellido : null,
        estadoVerificacion: typeof c.estado_verificacion === 'string' ? c.estado_verificacion : null,
        rostroVerificado: c.rostro_verificado === true,
      },
    };
  }

  private fallo(paso: string, error: unknown): ErrorFotoPerfil {
    const codigo = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
    this.logger.error(`Conductor asignado: lectura de ${paso} falló (código ${typeof codigo === 'string' ? codigo : 'sin código'})`);
    return new ErrorFotoPerfil('ALMACENAMIENTO_NO_DISPONIBLE');
  }
}
