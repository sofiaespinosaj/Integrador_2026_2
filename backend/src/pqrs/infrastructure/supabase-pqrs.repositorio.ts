import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { FiltrosPqrsQuery, Pqrs, PqrsDetalleAdmin } from '../domain/pqrs.js';
import type { CrearPqrsDto } from '../presentation/dto/crear-pqrs.dto.js';
import type { ActualizarPqrsAdminDto } from '../presentation/dto/actualizar-pqrs-admin.dto.js';

type Fila = Record<string, unknown>;

@Injectable()
export class SupabasePqrsRepositorio {
  private readonly logger = new Logger(SupabasePqrsRepositorio.name);
  private readonly db: SupabaseClient;

  constructor(config: ConfigService) {
    this.db = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      {
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );
  }

  async crear(usuarioId: string, dto: CrearPqrsDto): Promise<Pqrs> {
    if (dto.servicio_id) {
      const { data: cliente } = await this.db
        .from('clientes')
        .select('id')
        .eq('user_id', usuarioId)
        .maybeSingle();

      const { data: conductor } = await this.db
        .from('conductores')
        .select('id')
        .eq('user_id', usuarioId)
        .maybeSingle();

      const clienteId = cliente?.id;
      const conductorId = conductor?.id;

      const { data: servicio, error: servicioErr } = await this.db
        .from('servicios')
        .select('id, cliente_id, conductor_id')
        .eq('id', dto.servicio_id)
        .maybeSingle();

      if (servicioErr || !servicio) {
        throw new BadRequestException('El servicio asociado no existe o no pertenece a tu usuario');
      }

      const perteneceACliente = Boolean(clienteId && servicio.cliente_id === clienteId);
      const perteneceAConductor = Boolean(conductorId && servicio.conductor_id === conductorId);

      if (!perteneceACliente && !perteneceAConductor) {
        throw new BadRequestException('El servicio asociado no existe o no pertenece a tu usuario');
      }
    }

    const { data, error } = await this.db
      .from('pqrs')
      .insert({
        usuario_id: usuarioId,
        servicio_id: dto.servicio_id || null,
        tipo: dto.tipo,
        asunto: dto.asunto,
        descripcion: dto.descripcion,
        estado: 'abierto',
      })
      .select('id, radicado, usuario_id, servicio_id, tipo, asunto, descripcion, estado, respuesta_admin, created_at, updated_at')
      .single();

    if (error || !data) {
      throw new Error(`Error al crear PQRS en Supabase: ${error?.message || 'Desconocido'}`);
    }

    return this.mapearPqrs(data as Fila);
  }

  async listarPorUsuario(usuarioId: string): Promise<Pqrs[]> {
    const { data, error } = await this.db
      .from('pqrs')
      .select('id, radicado, usuario_id, servicio_id, tipo, asunto, descripcion, estado, respuesta_admin, created_at, updated_at')
      .eq('usuario_id', usuarioId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(`Error al listar PQRS del usuario: ${error.message}`);
    }

    return (data || []).map((f) => this.mapearPqrs(f as Fila));
  }

  async obtenerPorIdYUsuario(id: string, usuarioId: string): Promise<Pqrs> {
    const { data, error } = await this.db
      .from('pqrs')
      .select('id, radicado, usuario_id, servicio_id, tipo, asunto, descripcion, estado, respuesta_admin, created_at, updated_at')
      .eq('id', id)
      .eq('usuario_id', usuarioId)
      .maybeSingle();

    if (error || !data) {
      throw new NotFoundException('La PQRS solicitada no existe o no pertenece al usuario');
    }

    return this.mapearPqrs(data as Fila);
  }

  async listarServiciosAsociables(usuarioId: string): Promise<Array<{ id: string; fecha: string; estado: string; tipoLavado?: string; placa?: string }>> {
    // Buscar si es cliente
    const { data: cliente } = await this.db
      .from('clientes')
      .select('id')
      .eq('user_id', usuarioId)
      .maybeSingle();

    // Buscar si es conductor
    const { data: conductor } = await this.db
      .from('conductores')
      .select('id')
      .eq('user_id', usuarioId)
      .maybeSingle();

    let query = this.db
      .from('servicios')
      .select('id, estado, created_at, tipos_lavado(nombre), vehiculos(placa)')
      .order('created_at', { ascending: false })
      .limit(15);

    if (cliente?.id && conductor?.id) {
      query = query.or(`cliente_id.eq.${cliente.id},conductor_id.eq.${conductor.id}`);
    } else if (cliente?.id) {
      query = query.eq('cliente_id', cliente.id);
    } else if (conductor?.id) {
      query = query.eq('conductor_id', conductor.id);
    } else {
      return [];
    }

    const { data, error } = await query;
    if (error || !data) return [];

    return (data as Fila[]).map((f) => {
      const tipo = Array.isArray(f.tipos_lavado) ? f.tipos_lavado[0] : f.tipos_lavado;
      const veh = Array.isArray(f.vehiculos) ? f.vehiculos[0] : f.vehiculos;
      return {
        id: String(f.id),
        fecha: String(f.created_at),
        estado: String(f.estado),
        tipoLavado: (tipo as Fila)?.nombre ? String((tipo as Fila).nombre) : undefined,
        placa: (veh as Fila)?.placa ? String((veh as Fila).placa) : undefined,
      };
    });
  }

  async adminListar(filtros: FiltrosPqrsQuery): Promise<{ items: PqrsDetalleAdmin[]; total: number }> {
    const page = filtros.page && filtros.page > 0 ? filtros.page : 1;
    const limit = filtros.limit && filtros.limit > 0 ? filtros.limit : 20;
    const offset = (page - 1) * limit;

    let consulta = this.db
      .from('pqrs')
      .select('id, radicado, usuario_id, servicio_id, tipo, asunto, descripcion, estado, respuesta_admin, created_at, updated_at', {
        count: 'exact',
      });

    if (filtros.estado) {
      consulta = consulta.eq('estado', filtros.estado);
    }
    if (filtros.tipo) {
      consulta = consulta.eq('tipo', filtros.tipo);
    }
    if (filtros.buscar && filtros.buscar.trim()) {
      const term = filtros.buscar.replace(/[,()%"']/g, '').trim();
      if (term) {
        const numRadicado = Number(term);
        if (!Number.isNaN(numRadicado) && Number.isInteger(numRadicado)) {
          consulta = consulta.or(`radicado.eq.${numRadicado},asunto.ilike.%${term}%`);
        } else {
          consulta = consulta.ilike('asunto', `%${term}%`);
        }
      }
    }

    consulta = consulta.order('created_at', { ascending: false }).range(offset, offset + limit - 1);

    const { data, count, error } = await consulta;
    if (error) {
      throw new Error(`Error al listar PQRS de administración: ${error.message}`);
    }

    const filas = (data || []) as Fila[];
    const items: PqrsDetalleAdmin[] = [];

    // Recolectar usuario_ids y servicio_ids únicos para hidratar datos
    const usuarioIds = [...new Set(filas.map((f) => String(f.usuario_id)).filter(Boolean))];
    const servicioIds = [...new Set(filas.map((f) => f.servicio_id ? String(f.servicio_id) : null).filter(Boolean) as string[])];

    const mapaUsuarios = await this.obtenerMapaUsuarios(usuarioIds);
    const mapaServicios = await this.obtenerMapaServicios(servicioIds);

    for (const f of filas) {
      const pqrsBase = this.mapearPqrs(f);
      items.push({
        ...pqrsBase,
        usuario: mapaUsuarios.get(pqrsBase.usuario_id) ?? null,
        servicio: pqrsBase.servicio_id ? mapaServicios.get(pqrsBase.servicio_id) ?? null : null,
      });
    }

    return {
      items,
      total: count ?? items.length,
    };
  }

  async adminObtenerDetalle(id: string): Promise<PqrsDetalleAdmin> {
    const { data, error } = await this.db
      .from('pqrs')
      .select('id, radicado, usuario_id, servicio_id, tipo, asunto, descripcion, estado, respuesta_admin, created_at, updated_at')
      .eq('id', id)
      .maybeSingle();

    if (error || !data) {
      throw new NotFoundException(`No existe la PQRS con ID ${id}`);
    }

    const pqrs = this.mapearPqrs(data as Fila);
    const mapaUsuarios = await this.obtenerMapaUsuarios([pqrs.usuario_id]);
    const mapaServicios = pqrs.servicio_id ? await this.obtenerMapaServicios([pqrs.servicio_id]) : new Map();

    return {
      ...pqrs,
      usuario: mapaUsuarios.get(pqrs.usuario_id) ?? null,
      servicio: pqrs.servicio_id ? mapaServicios.get(pqrs.servicio_id) ?? null : null,
    };
  }

  async adminActualizar(id: string, dto: ActualizarPqrsAdminDto): Promise<PqrsDetalleAdmin> {
    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (dto.estado !== undefined) {
      payload.estado = dto.estado;
    }
    if (dto.respuesta_admin !== undefined) {
      payload.respuesta_admin = dto.respuesta_admin;
    }

    const { error } = await this.db
      .from('pqrs')
      .update(payload)
      .eq('id', id);

    if (error) {
      throw new Error(`Error al actualizar PQRS: ${error.message}`);
    }

    return this.adminObtenerDetalle(id);
  }

  async obtenerContextoNotificacion(
    usuarioId: string,
    servicioId?: string | null,
  ): Promise<{
    solicitanteNombre: string;
    solicitanteEmail?: string;
    servicioResumen?: string | null;
  }> {
    const mapaUsuarios = await this.obtenerMapaUsuarios([usuarioId]);
    const usuario = mapaUsuarios.get(usuarioId);

    let solicitanteNombre = 'Usuario';
    let solicitanteEmail: string | undefined;

    if (usuario) {
      const nombreCompleto = [usuario.nombre, usuario.apellido].filter(Boolean).join(' ').trim();
      const rolLegible = usuario.rol ? ` (${usuario.rol.charAt(0).toUpperCase() + usuario.rol.slice(1)})` : '';
      solicitanteNombre = nombreCompleto ? `${nombreCompleto}${rolLegible}` : `Usuario${rolLegible}`;
      solicitanteEmail = usuario.email;
    }

    let servicioResumen: string | null = null;
    if (servicioId) {
      const { data: serv } = await this.db
        .from('servicios')
        .select('id, estado, created_at, tipos_lavado(nombre), vehiculos(placa)')
        .eq('id', servicioId)
        .maybeSingle();

      if (serv) {
        const s = serv as Fila;
        const tipoObj = Array.isArray(s.tipos_lavado) ? s.tipos_lavado[0] : s.tipos_lavado;
        const vehObj = Array.isArray(s.vehiculos) ? s.vehiculos[0] : s.vehiculos;
        const nombreTipo = (tipoObj as Fila)?.nombre ? String((tipoObj as Fila).nombre) : 'Lavado General';
        const placa = (vehObj as Fila)?.placa ? String((vehObj as Fila).placa) : null;
        const estado = s.estado ? String(s.estado) : 'solicitado';

        servicioResumen = placa
          ? `${nombreTipo} • Placa: ${placa} (${estado})`
          : `${nombreTipo} (${estado})`;
      }
    }

    return {
      solicitanteNombre,
      solicitanteEmail,
      servicioResumen,
    };
  }

  private mapearPqrs(f: Fila): Pqrs {
    return {
      id: String(f.id),
      radicado: Number(f.radicado),
      usuario_id: String(f.usuario_id),
      servicio_id: f.servicio_id ? String(f.servicio_id) : null,
      tipo: f.tipo as Pqrs['tipo'],
      asunto: String(f.asunto),
      descripcion: String(f.descripcion),
      estado: f.estado as Pqrs['estado'],
      respuesta_admin: f.respuesta_admin ? String(f.respuesta_admin) : null,
      created_at: String(f.created_at),
      updated_at: String(f.updated_at),
    };
  }

  private async obtenerMapaUsuarios(usuarioIds: string[]) {
    const mapa = new Map<string, { id: string; email?: string; nombre?: string; apellido?: string; telefono?: string; rol?: string }>();
    if (usuarioIds.length === 0) return mapa;

    // 1. Buscar en conductores para identificar su rol y nombres
    // La tabla conductores no posee columnas de correo ni telefono (estos residen en auth.users)
    try {
      const { data: conductores, error: errConductores } = await this.db
        .from('conductores')
        .select('user_id, nombre, apellido')
        .in('user_id', usuarioIds);

      if (errConductores) {
        this.logger.warn(`Error consultando conductores para PQRS: ${errConductores.message}`);
      } else {
        for (const cd of (conductores || []) as Fila[]) {
          mapa.set(String(cd.user_id), {
            id: String(cd.user_id),
            nombre: cd.nombre ? String(cd.nombre) : undefined,
            apellido: cd.apellido ? String(cd.apellido) : undefined,
            rol: 'conductor',
          });
        }
      }
    } catch (e: any) {
      this.logger.warn(`Excepción consultando conductores para PQRS: ${e?.message}`);
    }

    // 2. Buscar en clientes para los que sean clientes o para complementar datos
    try {
      const { data: clientes, error: errClientes } = await this.db
        .from('clientes')
        .select('user_id, nombre, apellido, telefono, correo')
        .in('user_id', usuarioIds);

      if (errClientes) {
        this.logger.warn(`Error consultando clientes para PQRS: ${errClientes.message}`);
      } else {
        for (const c of (clientes || []) as Fila[]) {
          const uid = String(c.user_id);
          const existente = mapa.get(uid);
          if (existente) {
            if (!existente.email && c.correo) existente.email = String(c.correo);
            if (!existente.telefono && c.telefono) existente.telefono = String(c.telefono);
          } else {
            mapa.set(uid, {
              id: uid,
              email: c.correo ? String(c.correo) : undefined,
              nombre: c.nombre ? String(c.nombre) : undefined,
              apellido: c.apellido ? String(c.apellido) : undefined,
              telefono: c.telefono ? String(c.telefono) : undefined,
              rol: 'cliente',
            });
          }
        }
      }
    } catch (e: any) {
      this.logger.warn(`Excepción consultando clientes para PQRS: ${e?.message}`);
    }

    // 3. Hidratar desde auth.users (esencial para conductores, ya que su correo y teléfono residen en auth.users)
    await Promise.all(
      usuarioIds.map(async (uid) => {
        const item = mapa.get(uid);
        if (!item || !item.email || !item.nombre) {
          try {
            if (this.db.auth?.admin?.getUserById) {
              const { data: authData, error: authErr } = await this.db.auth.admin.getUserById(uid);
              if (!authErr && authData?.user) {
                const u = authData.user;
                const meta = (u.user_metadata || {}) as Record<string, unknown>;
                const appMeta = (u.app_metadata || {}) as Record<string, unknown>;
                const rolAuth = (appMeta.role as string) || (meta.role as string);
                const nombreAuth = (meta.names || meta.nombre || meta.full_name) as string | undefined;
                const apellidoAuth = (meta.lastNames || meta.apellido) as string | undefined;
                const telAuth = (u.phone || meta.phone || meta.telefono) as string | undefined;

                if (item) {
                  if (!item.email && u.email) item.email = u.email;
                  if (!item.telefono && telAuth) item.telefono = telAuth;
                  if (!item.nombre && nombreAuth) item.nombre = nombreAuth;
                  if (!item.apellido && apellidoAuth) item.apellido = apellidoAuth;
                  if (rolAuth === 'conductor') item.rol = 'conductor';
                } else {
                  mapa.set(uid, {
                    id: uid,
                    email: u.email ?? undefined,
                    nombre: nombreAuth,
                    apellido: apellidoAuth,
                    telefono: telAuth,
                    rol: rolAuth === 'conductor' ? 'conductor' : (rolAuth || 'cliente'),
                  });
                }
              }
            }
          } catch (err: any) {
            this.logger.warn(`No se pudo consultar auth.users para ${uid}: ${err?.message}`);
          }
        }
      }),
    );

    return mapa;
  }

  private async obtenerMapaServicios(servicioIds: string[]) {
    const mapa = new Map<string, { id: string; estado?: string; precio?: number; created_at?: string; direccion_recogida?: string; direccion_entrega?: string }>();
    if (servicioIds.length === 0) return mapa;

    const { data: servicios } = await this.db
      .from('servicios')
      .select('id, estado, precio, created_at, direccion_recogida, direccion_entrega')
      .in('id', servicioIds);

    for (const s of (servicios || []) as Fila[]) {
      mapa.set(String(s.id), {
        id: String(s.id),
        estado: s.estado ? String(s.estado) : undefined,
        precio: s.precio ? Number(s.precio) : undefined,
        created_at: s.created_at ? String(s.created_at) : undefined,
        direccion_recogida: s.direccion_recogida ? String(s.direccion_recogida) : undefined,
        direccion_entrega: s.direccion_entrega ? String(s.direccion_entrega) : undefined,
      });
    }

    return mapa;
  }
}
