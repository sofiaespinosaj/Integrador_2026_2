import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { UMBRAL_BAJA } from '../../reportes-inicial/domain/bandas-confianza.js';
import { esEstadoServicio } from '../../servicios/domain/matriz-transiciones.js';
import { CryptoBancarioService } from '../../datos-bancarios/application/crypto-bancario.service.js';
import type { ConductorEnVivoDto } from '../presentation/dto/conductor-en-vivo.dto.js';
import {
  AdminDashboardRepositorio,
  type ClienteListado,
  type ConductorListado,
  type FiltroDevolucionesAdmin,
  type FiltroServicios,
  type FilaServicioResumen,
  type LavaderoListado,
  type ReporteTelemetria,
  type ServicioDetalleAdmin,
  type ServicioListado,
  type SolicitudDevolucionAdmin,
  type TipoLavadoAdminDto,
  type VehiculoListado,
  type VerificacionRostro,
} from '../application/admin-dashboard.repositorio.js';
import {
  enmascarar,
  type AlertaDto,
  type CuentaBancariaAdmin,
  type DispersarLiquidacionLavaderoResultado,
  type DispersarNominaResultado,
  type FilaEvento,
  type PaginaDto,
  type Paginacion,
  type ResumenLiquidacionLavaderos,
  type ResumenNominaConductores,
} from '../domain/admin-dashboard.js';

const TAMANO_LOTE = 1000;
const TOPE_FILAS = 20_000; // Defensa: un agregado nunca lee más que esto.
const TOPE_ALERTAS = 100;
const COLUMNA_INEXISTENTE = '42703';

type Fila = Record<string, unknown>;

const uno = <T>(relacion: T | T[] | null | undefined): T | null =>
  Array.isArray(relacion) ? (relacion[0] ?? null) : (relacion ?? null);
const texto = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const num = (v: unknown): number | null => {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const nombreCompleto = (f: Fila | null | undefined): string =>
  f ? [texto(f.nombre), texto(f.apellido)].filter(Boolean).join(' ') : '';

// Solo SELECT con la llave de servicio (las tablas de IA no tienen políticas para otros). Los errores llevan solo el
// código de la base: nunca la fila ni datos personales.
@Injectable()
export class SupabaseAdminDashboardRepositorio extends AdminDashboardRepositorio {
  private readonly logger = new Logger(SupabaseAdminDashboardRepositorio.name);
  private readonly db: SupabaseClient;

  constructor(config: ConfigService, private readonly crypto: CryptoBancarioService) {
    super();
    this.db = createClient(config.getOrThrow<string>('SUPABASE_URL'), config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  private fallo(contexto: string, error: { code?: string } | null): never {
    throw new Error(`No se pudo leer ${contexto} (${error?.code ?? 'desconocido'})`);
  }

  // Lee en lotes hasta TOPE_FILAS. `construir` arma la consulta con su rango.
  private async leerTodo(
    contexto: string,
    construir: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { code?: string } | null }>,
  ): Promise<Fila[]> {
    const filas: Fila[] = [];
    for (let desde = 0; desde < TOPE_FILAS; desde += TAMANO_LOTE) {
      const { data, error } = await construir(desde, desde + TAMANO_LOTE - 1);
      if (error) this.fallo(contexto, error);
      const lote = (data ?? []) as Fila[];
      filas.push(...lote);
      if (lote.length < TAMANO_LOTE) break;
    }
    return filas;
  }

  async esAdministrador(userId: string): Promise<boolean> {
    const { data, error } = await this.db.from('administradores').select('user_id').eq('user_id', userId).maybeSingle();
    if (error) this.fallo('administradores', error);
    return data !== null;
  }

  async serviciosEnRango(desde: Date, hasta: Date): Promise<FilaServicioResumen[]> {
    const leer = (columnas: string) =>
      this.leerTodo('servicios', (a, b) =>
        this.db
          .from('servicios')
          .select(columnas)
          .gte('created_at', desde.toISOString())
          .lte('created_at', hasta.toISOString())
          .order('created_at', { ascending: true })
          .range(a, b),
      );
    let filas: Fila[];
    try {
      filas = await leer('id, estado, precio, monto_cobro_desplazamiento, created_at');
    } catch (e) {
      // Si la columna de HU29 no está en esa base, el panel sigue funcionando sin cobros por cancelación.
      if (!(e instanceof Error) || !e.message.includes(COLUMNA_INEXISTENTE)) throw e;
      filas = await leer('id, estado, precio, created_at');
    }
    return filas.map((f) => ({
      id: String(f.id),
      estado: String(f.estado),
      precio: num(f.precio) ?? 0,
      montoCobroDesplazamiento: num(f.monto_cobro_desplazamiento) ?? 0,
      createdAt: String(f.created_at),
    }));
  }

  async ingresosAcumulados(): Promise<number> {
    const filas = await this.leerTodo('ingresos', (a, b) =>
      this.db.from('servicios').select('precio').eq('estado', 'servicio_finalizado').order('id').range(a, b),
    );
    return filas.reduce((acc, f) => acc + (num(f.precio) ?? 0), 0);
  }

  async eventosDeServicios(servicioIds: string[]): Promise<FilaEvento[]> {
    const eventos: FilaEvento[] = [];
    for (let i = 0; i < servicioIds.length; i += 200) {
      const lote = servicioIds.slice(i, i + 200);
      const filas = await this.leerTodo('historial_estados', (a, b) =>
        this.db.from('historial_estados').select('id, servicio_id, estado, created_at').in('servicio_id', lote).order('id').range(a, b),
      );
      for (const f of filas) {
        if (esEstadoServicio(f.estado)) {
          eventos.push({ id: String(f.id), servicioId: String(f.servicio_id), estado: f.estado, createdAt: String(f.created_at) });
        }
      }
    }
    return eventos;
  }

  async estadosVerificacionConductores(): Promise<(string | null)[]> {
    const filas = await this.leerTodo('conductores', (a, b) =>
      this.db.from('conductores').select('estado_verificacion').order('id').range(a, b),
    );
    return filas.map((f) => texto(f.estado_verificacion));
  }

  // ---- Alertas -----------------------------------------------------------------------------------------------

  // Casos escalados al administrador: el rechazo máximo del cliente al reporte inicial (HU15) y el desacuerdo sin resolver con el reporte comparativo (HU19).
  async alertasReportesEscalados(): Promise<AlertaDto[]> {
    const [iniciales, comparativos] = await Promise.all([
      this.db
        .from('reportes_estado_inicial')
        .select('id, servicio_id, estado, ronda, escalado_at')
        .not('escalado_at', 'is', null)
        .eq('estado', 'con_discrepancia')
        .order('escalado_at', { ascending: false })
        .limit(TOPE_ALERTAS),
      this.db
        .from('reportes_comparativos')
        .select('id, servicio_id, estado, escalado_at')
        .not('escalado_at', 'is', null)
        .eq('estado', 'con_desacuerdo')
        .order('escalado_at', { ascending: false })
        .limit(TOPE_ALERTAS),
    ]);
    if (iniciales.error) this.fallo('reportes escalados', iniciales.error);
    if (comparativos.error) this.fallo('reportes comparativos escalados', comparativos.error);
    const deIniciales: AlertaDto[] = ((iniciales.data ?? []) as Fila[]).map((f) => ({
      tipo: 'reporte_escalado',
      severidad: 'alta',
      motivo: `El cliente rechazó el reporte del vehículo (ronda ${String(f.ronda ?? '?')}) y el caso fue escalado al administrador`,
      detectadaAt: texto(f.escalado_at),
      servicioId: String(f.servicio_id),
      conductorId: null,
      destino: 'detalle_servicio',
    }));
    const deComparativos: AlertaDto[] = ((comparativos.data ?? []) as Fila[]).map((f) => ({
      tipo: 'reporte_escalado',
      severidad: 'alta',
      motivo: 'El cliente no está de acuerdo con el reporte comparativo (antes y después) y el caso fue escalado al administrador',
      detectadaAt: texto(f.escalado_at),
      servicioId: String(f.servicio_id),
      conductorId: null,
      destino: 'detalle_servicio',
    }));
    return [...deIniciales, ...deComparativos].sort((a, b) => (b.detectadaAt ?? '').localeCompare(a.detectadaAt ?? '')).slice(0, TOPE_ALERTAS);
  }

  // Hallazgos de IA con banda «baja» en reportes todavía vigentes y sin aceptar.
  async alertasBajaConfianza(): Promise<AlertaDto[]> {
    const { data, error } = await this.db
      .from('reporte_hallazgos')
      .select('reporte_id, confianza, tipo, created_at, reportes_estado_inicial(servicio_id, estado)')
      .eq('origen', 'ia')
      .lt('confianza', UMBRAL_BAJA)
      .in('estado', ['propuesto', 'confirmado'])
      .order('created_at', { ascending: false })
      .limit(TOPE_ALERTAS * 3);
    if (error) this.fallo('hallazgos de IA', error);
    const porServicio = new Map<string, { min: number; n: number; at: string | null }>();
    for (const f of (data ?? []) as Fila[]) {
      const reporte = uno(f.reportes_estado_inicial as Fila | Fila[] | null);
      const estado = texto(reporte?.estado);
      const servicioId = texto(reporte?.servicio_id);
      if (!servicioId || !estado || estado === 'reemplazado' || estado === 'aceptado') continue;
      const c = num(f.confianza);
      if (c === null) continue;
      const previo = porServicio.get(servicioId);
      porServicio.set(servicioId, {
        min: Math.min(previo?.min ?? c, c),
        n: (previo?.n ?? 0) + 1,
        at: previo?.at ?? texto(f.created_at),
      });
    }
    return [...porServicio.entries()].slice(0, TOPE_ALERTAS).map(([servicioId, v]) => ({
      tipo: 'ia_baja_confianza',
      severidad: 'media',
      motivo: `${v.n} hallazgo(s) de la IA con confianza baja (mínima ${(v.min * 100).toFixed(0)} %)`,
      detectadaAt: v.at,
      servicioId,
      conductorId: null,
      destino: 'detalle_servicio',
    }));
  }

  // Intentos de reconocimiento facial fallidos de conductores que siguen sin rostro verificado.
  async alertasRostroFallido(): Promise<AlertaDto[]> {
    const { data, error } = await this.db
      .from('verificaciones_rostro')
      .select('user_id, resultado')
      .neq('resultado', 'aprobado')
      .limit(TOPE_ALERTAS * 3);
    if (error) this.fallo('verificaciones de rostro', error);
    const intentos = new Map<string, number>();
    for (const f of (data ?? []) as Fila[]) {
      const u = texto(f.user_id);
      if (u) intentos.set(u, (intentos.get(u) ?? 0) + 1);
    }
    if (intentos.size === 0) return [];
    const conductores = await this.db
      .from('conductores')
      .select('id, user_id, rostro_verificado')
      .in('user_id', [...intentos.keys()].slice(0, TOPE_ALERTAS))
      .eq('rostro_verificado', false);
    if (conductores.error) this.fallo('conductores', conductores.error);
    return ((conductores.data ?? []) as Fila[]).map((c) => ({
      tipo: 'rostro_fallido',
      severidad: 'alta',
      motivo: `${intentos.get(String(c.user_id)) ?? 1} intento(s) de reconocimiento facial fallidos y el rostro sigue sin verificarse`,
      detectadaAt: null,
      servicioId: null,
      conductorId: String(c.id),
      destino: 'HU31_fallo_rostro',
    }));
  }

  async alertasConductoresPendientes(): Promise<AlertaDto[]> {
    const { data, error } = await this.db
      .from('conductores')
      .select('id, nombre, apellido')
      .eq('estado_verificacion', 'pendiente')
      .limit(TOPE_ALERTAS);
    if (error) this.fallo('conductores pendientes', error);
    return ((data ?? []) as Fila[]).map((c) => ({
      tipo: 'conductor_pendiente',
      severidad: 'media',
      motivo: `${nombreCompleto(c) || 'Conductor'} espera aprobación manual`,
      detectadaAt: null,
      servicioId: null,
      conductorId: String(c.id),
      destino: 'HU27_verificacion_conductor',
    }));
  }

  async alertasDevolucionesPendientes(): Promise<AlertaDto[]> {
    try {
      const { data, error } = await this.db
        .from('solicitudes_devolucion')
        .select('id, radicado, servicio_id, monto_a_devolver, created_at')
        .eq('estado', 'pendiente')
        .order('created_at', { ascending: false })
        .limit(TOPE_ALERTAS);
      if (error || !data) return [];
      return (data as Fila[]).map((d) => ({
        tipo: 'solicitud_devolucion',
        severidad: 'alta',
        motivo: `Solicitud de devolución ${String(d.radicado)} pendiente por $${Number(d.monto_a_devolver).toLocaleString('es-CO')}`,
        detectadaAt: texto(d.created_at),
        servicioId: String(d.servicio_id),
        conductorId: null,
        destino: 'HU42_devoluciones',
      }));
    } catch {
      return [];
    }
  }

  async totalPqrsAbiertas(): Promise<number> {
    try {
      const { count, error } = await this.db
        .from('pqrs')
        .select('*', { count: 'exact', head: true })
        .in('estado', ['abierto', 'en_proceso']);
      if (error) return 0;
      return count ?? 0;
    } catch {
      return 0;
    }
  }

  // ---- Servicios ---------------------------------------------------------------------------------------------

  private async nombres(tabla: 'clientes' | 'conductores', ids: string[]): Promise<Map<string, string>> {
    const mapa = new Map<string, string>();
    const unicos = [...new Set(ids.filter(Boolean))];
    if (unicos.length === 0) return mapa;
    const { data, error } = await this.db.from(tabla).select('id, nombre, apellido').in('id', unicos);
    if (error) this.fallo(tabla, error);
    for (const f of (data ?? []) as Fila[]) mapa.set(String(f.id), nombreCompleto(f));
    return mapa;
  }

  private aListado(f: Fila, clientes: Map<string, string>, conductores: Map<string, string>): ServicioListado {
    const tipo = uno(f.tipos_lavado as Fila | Fila[] | null);
    const veh = uno(f.vehiculos as Fila | Fila[] | null);
    const clienteId = texto(f.cliente_id);
    const conductorId = texto(f.conductor_id);
    return {
      id: String(f.id),
      estado: String(f.estado),
      precio: num(f.precio) ?? 0,
      creadoAt: String(f.created_at),
      fechaHoraRecogida: texto(f.fecha_hora_recogida),
      direccion: texto(f.direccion_recogida),
      tipoLavado: texto(tipo?.nombre),
      vehiculo: veh ? { placa: texto(veh.placa) ?? '', marca: texto(veh.marca) ?? '', linea: texto(veh.linea) ?? '' } : null,
      cliente: clienteId ? { id: clienteId, nombre: clientes.get(clienteId) ?? '' } : null,
      conductor: conductorId ? { id: conductorId, nombre: conductores.get(conductorId) ?? '' } : null,
    };
  }

  private static readonly COLUMNAS_LISTA =
    'id, estado, cliente_id, conductor_id, precio, created_at, fecha_hora_recogida, direccion_recogida, ' +
    'tipos_lavado(nombre), vehiculos(placa, marca, linea)';

  async listarServicios(filtro: FiltroServicios, pag: Paginacion): Promise<PaginaDto<ServicioListado>> {
    let consulta = this.db
      .from('servicios')
      .select(SupabaseAdminDashboardRepositorio.COLUMNAS_LISTA, { count: 'exact' });

    if (filtro.fecha) {
      const inicio = new Date(`${filtro.fecha}T00:00:00.000Z`).toISOString();
      const fin = new Date(`${filtro.fecha}T23:59:59.999Z`).toISOString();
      consulta = consulta.gte('created_at', inicio).lte('created_at', fin);
    } else {
      consulta = consulta.gte('created_at', filtro.desde.toISOString()).lte('created_at', filtro.hasta.toISOString());
    }

    if (filtro.estado) consulta = consulta.eq('estado', filtro.estado);

    if (filtro.placa && filtro.placa.trim()) {
      const termPlaca = filtro.placa.replace(/[,()%"']/g, '').trim();
      if (termPlaca) {
        const { data: vehs } = await this.db
          .from('vehiculos')
          .select('id')
          .ilike('placa', `%${termPlaca}%`);
        const vehIds = (vehs || []).map((v) => v.id);
        if (vehIds.length === 0) {
          return { items: [], page: pag.page, limit: pag.limit, total: 0 };
        }
        consulta = consulta.in('vehiculo_id', vehIds);
      }
    }

    if (filtro.cliente && filtro.cliente.trim()) {
      const termCli = filtro.cliente.replace(/[,()%"']/g, '').trim();
      if (termCli) {
        const { data: clis } = await this.db
          .from('clientes')
          .select('id')
          .or(`nombre.ilike.%${termCli}%,apellido.ilike.%${termCli}%`);
        const cliIds = (clis || []).map((c) => c.id);
        if (cliIds.length === 0) {
          return { items: [], page: pag.page, limit: pag.limit, total: 0 };
        }
        consulta = consulta.in('cliente_id', cliIds);
      }
    }

    if (filtro.conductor && filtro.conductor.trim()) {
      const termCond = filtro.conductor.replace(/[,()%"']/g, '').trim();
      if (termCond) {
        const { data: conds } = await this.db
          .from('conductores')
          .select('id')
          .or(`nombre.ilike.%${termCond}%,apellido.ilike.%${termCond}%`);
        const condIds = (conds || []).map((c) => c.id);
        if (condIds.length === 0) {
          return { items: [], page: pag.page, limit: pag.limit, total: 0 };
        }
        consulta = consulta.in('conductor_id', condIds);
      }
    }

    const desde = (pag.page - 1) * pag.limit;
    const { data, error, count } = await consulta.order('created_at', { ascending: false }).range(desde, desde + pag.limit - 1);
    if (error) this.fallo('servicios', error);
    const filas = (data ?? []) as unknown as Fila[];
    const clientes = await this.nombres('clientes', filas.map((f) => String(f.cliente_id ?? '')));
    const conductores = await this.nombres('conductores', filas.map((f) => String(f.conductor_id ?? '')));
    return { items: filas.map((f) => this.aListado(f, clientes, conductores)), page: pag.page, limit: pag.limit, total: count ?? filas.length };
  }

  async obtenerServicio(id: string): Promise<ServicioDetalleAdmin | null> {
    const { data, error } = await this.db
      .from('servicios')
      .select(`${SupabaseAdminDashboardRepositorio.COLUMNAS_LISTA}, lavadero_id, indicaciones_acceso, notas`)
      .eq('id', id)
      .maybeSingle();
    if (error) this.fallo('servicio', error);
    if (!data) return null;
    const f = data as unknown as Fila;
    const clientes = await this.nombres('clientes', [String(f.cliente_id ?? '')]);
    const conductores = await this.nombres('conductores', [String(f.conductor_id ?? '')]);
    let lavadero: ServicioDetalleAdmin['lavadero'] = null;
    const lavaderoId = texto(f.lavadero_id);
    if (lavaderoId) {
      const l = await this.db.from('lavaderos').select('id, nombre, direccion').eq('id', lavaderoId).maybeSingle();
      if (l.error) this.fallo('lavadero', l.error);
      if (l.data) lavadero = { id: String(l.data.id), nombre: String(l.data.nombre ?? ''), direccion: texto(l.data.direccion) };
    }
    // Cobro por desplazamiento (HU29): opcional, no rompe el detalle si la columna aún no existe.
    let monto = 0;
    const extra = await this.db.from('servicios').select('monto_cobro_desplazamiento').eq('id', id).maybeSingle();
    if (!extra.error) monto = num((extra.data as Fila | null)?.monto_cobro_desplazamiento) ?? 0;
    return {
      ...this.aListado(f, clientes, conductores),
      lavadero,
      indicacionesAcceso: texto(f.indicaciones_acceso),
      notas: texto(f.notas),
      montoCobroDesplazamiento: monto,
    };
  }

  async reportesDeServicio(servicioId: string): Promise<ReporteTelemetria[]> {
    const { data, error } = await this.db
      .from('reportes_estado_inicial')
      .select(
        'id, version, estado, generado_por, motivo_manual, proveedor, modelo, ronda, escalado_at, enviado_at, respondido_at, comentario_cliente, created_at',
      )
      .eq('servicio_id', servicioId)
      .order('version', { ascending: false });
    if (error) this.fallo('reportes', error);
    const reportes = (data ?? []) as Fila[];
    if (reportes.length === 0) return [];
    const hallazgos = await this.db
      .from('reporte_hallazgos')
      .select('id, reporte_id, tipo, confianza, origen, estado, no_coincide')
      .in('reporte_id', reportes.map((r) => String(r.id)));
    if (hallazgos.error) this.fallo('hallazgos', hallazgos.error);
    const porReporte = new Map<string, ReporteTelemetria['hallazgos']>();
    for (const h of (hallazgos.data ?? []) as Fila[]) {
      const lista = porReporte.get(String(h.reporte_id)) ?? [];
      lista.push({
        id: String(h.id),
        tipo: String(h.tipo),
        confianza: num(h.confianza),
        origen: String(h.origen),
        estado: String(h.estado),
        noCoincide: h.no_coincide === true,
      });
      porReporte.set(String(h.reporte_id), lista);
    }
    return reportes.map((r) => ({
      id: String(r.id),
      version: Number(r.version),
      estado: String(r.estado),
      generadoPor: String(r.generado_por),
      motivoManual: texto(r.motivo_manual),
      proveedor: texto(r.proveedor),
      modelo: texto(r.modelo),
      ronda: Number(r.ronda ?? 0),
      escaladoAt: texto(r.escalado_at),
      enviadoAt: texto(r.enviado_at),
      respondidoAt: texto(r.respondido_at),
      comentarioCliente: texto(r.comentario_cliente),
      createdAt: String(r.created_at),
      hallazgos: porReporte.get(String(r.id)) ?? [],
    }));
  }

  async rostrosDeServicio(servicioId: string): Promise<VerificacionRostro[]> {
    const s = await this.db.from('servicios').select('cliente_id, conductor_id').eq('id', servicioId).maybeSingle();
    if (s.error) this.fallo('servicio', s.error);
    if (!s.data) return [];
    const personas = new Map<string, 'cliente' | 'conductor'>();
    const clienteId = texto((s.data as Fila).cliente_id);
    const conductorId = texto((s.data as Fila).conductor_id);
    if (clienteId) {
      const c = await this.db.from('clientes').select('user_id').eq('id', clienteId).maybeSingle();
      if (c.error) this.fallo('cliente', c.error);
      const u = texto((c.data as Fila | null)?.user_id);
      if (u) personas.set(u, 'cliente');
    }
    if (conductorId) {
      const c = await this.db.from('conductores').select('user_id').eq('id', conductorId).maybeSingle();
      if (c.error) this.fallo('conductor', c.error);
      const u = texto((c.data as Fila | null)?.user_id);
      if (u) personas.set(u, 'conductor');
    }
    if (personas.size === 0) return [];
    const { data, error } = await this.db
      .from('verificaciones_rostro')
      .select('id, user_id, intento, coincidencia, prueba_vida, resultado')
      .in('user_id', [...personas.keys()])
      .order('id');
    if (error) this.fallo('verificaciones de rostro', error);
    return ((data ?? []) as Fila[]).map((v) => ({
      id: String(v.id),
      persona: personas.get(String(v.user_id)) ?? 'cliente',
      intento: num(v.intento),
      coincidencia: num(v.coincidencia),
      pruebaVida: typeof v.prueba_vida === 'boolean' ? v.prueba_vida : null,
      resultado: texto(v.resultado),
    }));
  }

  // ---- Entidades de solo lectura -----------------------------------------------------------------------------

  private aConductor(f: Fila): ConductorListado {
    return {
      id: String(f.id),
      nombre: nombreCompleto(f),
      cedula: enmascarar(texto(f.cedula)),
      telefono: texto(f.telefono),
      estadoVerificacion: texto(f.estado_verificacion),
      estadoDisponibilidad: texto(f.estado_disponibilidad),
      rostroVerificado: f.rostro_verificado === true,
      vencimientoLicencia: texto(f.vencimiento_licencia),
    };
  }

  private static readonly COLUMNAS_CONDUCTOR =
    'id, nombre, apellido, cedula, telefono, estado_verificacion, estado_disponibilidad, rostro_verificado, vencimiento_licencia';

  async listarConductores(estado: string | undefined, pag: Paginacion, buscar?: string, disponibilidad?: string): Promise<PaginaDto<ConductorListado>> {
    let consulta = this.db.from('conductores').select(SupabaseAdminDashboardRepositorio.COLUMNAS_CONDUCTOR, { count: 'exact' });
    if (estado) consulta = consulta.eq('estado_verificacion', estado);
    if (disponibilidad) consulta = consulta.eq('estado_disponibilidad', disponibilidad);
    if (buscar && buscar.trim()) {
      const term = buscar.replace(/[,()%"']/g, '').trim();
      if (term) {
        consulta = consulta.or(`nombre.ilike.%${term}%,apellido.ilike.%${term}%,cedula.ilike.%${term}%,telefono.ilike.%${term}%`);
      }
    }
    const desde = (pag.page - 1) * pag.limit;
    const { data, error, count } = await consulta.order('id').range(desde, desde + pag.limit - 1);
    if (error) this.fallo('conductores', error);
    const filas = (data ?? []) as unknown as Fila[];
    return { items: filas.map((f) => this.aConductor(f)), page: pag.page, limit: pag.limit, total: count ?? filas.length };
  }

  async listarConductoresDisponiblesEnVivo(): Promise<ConductorEnVivoDto[]> {
    const { data: rpcData, error: rpcError } = await this.db.rpc('obtener_conductores_disponibles_mapa');
    if (!rpcError && Array.isArray(rpcData)) {
      return rpcData
        .filter(
          (row: any) =>
            row?.conductor_id &&
            row?.latitud != null &&
            row?.longitud != null &&
            Number.isFinite(Number(row.latitud)) &&
            Number.isFinite(Number(row.longitud)),
        )
        .map((row: any) => ({
          id: String(row.conductor_id),
          nombreCompleto: `${row.nombre ?? ''} ${row.apellido ?? ''}`.trim() || 'Conductor',
          telefono: row.telefono ? String(row.telefono) : null,
          estadoDisponibilidad: String(row.estado_disponibilidad ?? 'disponible'),
          latitud: Number(row.latitud),
          longitud: Number(row.longitud),
          ultimaActualizacion: String(row.ultima_actualizacion ?? new Date().toISOString()),
        }));
    }

    if (rpcError) {
      this.logger.warn(`RPC obtener_conductores_disponibles_mapa no disponible (${rpcError.message}); ejecutando consulta fallback.`);
    }

    const { data: conductores, error: condError } = await this.db
      .from('conductores')
      .select('id, nombre, apellido, telefono, estado_disponibilidad')
      .eq('estado_disponibilidad', 'disponible')
      .eq('estado_verificacion', 'verificado');

    if (condError) this.fallo('conductores disponibles en vivo', condError);
    if (!conductores || conductores.length === 0) return [];

    const promesas = (conductores as any[]).map(async (c) => {
      const { data: pos } = await this.db
        .from('ubicaciones_conductor')
        .select('latitud, longitud, created_at')
        .eq('conductor_id', c.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (
        pos?.latitud != null &&
        pos?.longitud != null &&
        Number.isFinite(Number(pos.latitud)) &&
        Number.isFinite(Number(pos.longitud))
      ) {
        return {
          id: String(c.id),
          nombreCompleto: `${c.nombre ?? ''} ${c.apellido ?? ''}`.trim() || 'Conductor',
          telefono: c.telefono ? String(c.telefono) : null,
          estadoDisponibilidad: String(c.estado_disponibilidad),
          latitud: Number(pos.latitud),
          longitud: Number(pos.longitud),
          ultimaActualizacion: String(pos.created_at ?? new Date().toISOString()),
        } as ConductorEnVivoDto;
      }
      return null;
    });

    const resultados = await Promise.all(promesas);
    return resultados.filter((item): item is ConductorEnVivoDto => item !== null);
  }

  async obtenerConductor(id: string): Promise<ConductorListado | null> {
    const { data, error } = await this.db
      .from('conductores')
      .select(SupabaseAdminDashboardRepositorio.COLUMNAS_CONDUCTOR)
      .eq('id', id)
      .maybeSingle();
    if (error) this.fallo('conductor', error);
    return data ? this.aConductor(data as unknown as Fila) : null;
  }

  async actualizarEstadoConductor(id: string, estado: string): Promise<ConductorListado | null> {
    const payload =
      estado === 'rechazado' || estado === 'suspendido'
        ? { estado_verificacion: estado, estado_disponibilidad: 'inactivo' }
        : { estado_verificacion: estado };

    const { data, error } = await this.db
      .from('conductores')
      .update(payload)
      .eq('id', id)
      .select(SupabaseAdminDashboardRepositorio.COLUMNAS_CONDUCTOR)
      .maybeSingle();
    if (error) this.fallo('actualizar conductor', error);
    return data ? this.aConductor(data as unknown as Fila) : null;
  }

  async listarClientes(pag: Paginacion, buscar?: string, estado?: string): Promise<PaginaDto<ClienteListado>> {
    let consulta = this.db
      .from('clientes')
      .select('id, nombre, apellido, correo, cedula, telefono, rostro_verificado', { count: 'exact' });

    if (estado === 'verificado') {
      consulta = consulta.eq('rostro_verificado', true);
    } else if (estado === 'sin_verificar') {
      consulta = consulta.or('rostro_verificado.is.null,rostro_verificado.eq.false');
    }

    if (buscar && buscar.trim()) {
      const term = buscar.replace(/[,()%"']/g, '').trim();
      if (term) {
        consulta = consulta.or(`nombre.ilike.%${term}%,apellido.ilike.%${term}%,correo.ilike.%${term}%,cedula.ilike.%${term}%,telefono.ilike.%${term}%`);
      }
    }

    const desde = (pag.page - 1) * pag.limit;
    const { data, error, count } = await consulta
      .order('id')
      .range(desde, desde + pag.limit - 1);
    if (error) this.fallo('clientes', error);
    const filas = (data ?? []) as Fila[];
    return {
      items: filas.map((f) => ({
        id: String(f.id),
        nombre: nombreCompleto(f),
        correo: texto(f.correo),
        cedula: enmascarar(texto(f.cedula)),
        telefono: texto(f.telefono),
        rostroVerificado: Boolean(f.rostro_verificado),
      })),
      page: pag.page,
      limit: pag.limit,
      total: count ?? filas.length,
    };
  }

  async actualizarEstadoCliente(id: string, verificado: boolean): Promise<ClienteListado | null> {
    const { data, error } = await this.db
      .from('clientes')
      .update({ rostro_verificado: verificado })
      .eq('id', id)
      .select('id, nombre, apellido, correo, cedula, telefono, rostro_verificado')
      .maybeSingle();
    if (error) this.fallo('actualizar cliente', error);
    if (!data) return null;
    const f = data as Fila;
    return {
      id: String(f.id),
      nombre: nombreCompleto(f),
      correo: texto(f.correo),
      cedula: enmascarar(texto(f.cedula)),
      telefono: texto(f.telefono),
      rostroVerificado: Boolean(f.rostro_verificado),
    };
  }

  async listarVehiculos(pag: Paginacion, buscar?: string): Promise<PaginaDto<VehiculoListado>> {
    let consulta = this.db
      .from('vehiculos')
      .select('id, placa, marca, linea, modelo, color', { count: 'exact' });

    if (buscar && buscar.trim()) {
      const term = buscar.replace(/[,()%"']/g, '').trim();
      if (term) {
        consulta = consulta.or(`placa.ilike.%${term}%,marca.ilike.%${term}%,linea.ilike.%${term}%,color.ilike.%${term}%`);
      }
    }

    const desde = (pag.page - 1) * pag.limit;
    const { data, error, count } = await consulta
      .order('id')
      .range(desde, desde + pag.limit - 1);
    if (error) this.fallo('vehículos', error);
    const filas = (data ?? []) as Fila[];
    return {
      items: filas.map((f) => ({
        id: String(f.id),
        placa: texto(f.placa) ?? '',
        marca: texto(f.marca),
        linea: texto(f.linea),
        modelo: num(f.modelo),
        color: texto(f.color),
      })),
      page: pag.page,
      limit: pag.limit,
      total: count ?? filas.length,
    };
  }

  async listarLavaderos(pag: Paginacion): Promise<PaginaDto<LavaderoListado>> {
    const desde = (pag.page - 1) * pag.limit;
    const { data, error, count } = await this.db
      .from('lavaderos')
      .select('id, nombre, direccion, telefono, estado, horarios, visible_en_catalogo, latitud, longitud, foto_url, usuario_id, nit', { count: 'exact' })
      .order('nombre')
      .range(desde, desde + pag.limit - 1);
    if (error) this.fallo('lavaderos', error);
    const filas = (data ?? []) as Fila[];
    return {
      items: filas.map((f) => ({
        id: String(f.id),
        nombre: texto(f.nombre) ?? '',
        direccion: texto(f.direccion),
        telefono: texto(f.telefono),
        estado: texto(f.estado),
        horarios: texto(f.horarios),
        visibleEnCatalogo: typeof f.visible_en_catalogo === 'boolean' ? f.visible_en_catalogo : null,
        latitud: num(f.latitud),
        longitud: num(f.longitud),
        fotoUrl: texto(f.foto_url),
        usuarioId: texto(f.usuario_id),
        nit: texto(f.nit),
      })),
      page: pag.page,
      limit: pag.limit,
      total: count ?? filas.length,
    };
  }

  async crearLavadero(datos: {
    nombre: string;
    nit?: string;
    direccion?: string;
    telefono?: string;
    horarios?: string;
    latitud?: number;
    longitud?: number;
    fotoUrl?: string;
    estado?: string;
    visibleEnCatalogo?: boolean;
  }): Promise<LavaderoListado> {
    const { data, error } = await this.db
      .from('lavaderos')
      .insert({
        nombre: datos.nombre,
        nit: datos.nit ?? null,
        direccion: datos.direccion ?? null,
        telefono: datos.telefono ?? null,
        horarios: datos.horarios ?? null,
        latitud: datos.latitud ?? null,
        longitud: datos.longitud ?? null,
        foto_url: datos.fotoUrl ?? null,
        estado: datos.estado ?? 'activo',
        visible_en_catalogo: datos.visibleEnCatalogo ?? true,
        usuario_id: null, // Criterio 4: Lavadero institucional / aliado registrado por admin con usuario_id NULL
      })
      .select('id, nombre, direccion, telefono, estado, horarios, visible_en_catalogo, latitud, longitud, foto_url, usuario_id, nit')
      .single();

    if (error) this.fallo('crear lavadero', error);
    const f = data as Fila;
    return {
      id: String(f.id),
      nombre: texto(f.nombre) ?? '',
      direccion: texto(f.direccion),
      telefono: texto(f.telefono),
      estado: texto(f.estado),
      horarios: texto(f.horarios),
      visibleEnCatalogo: typeof f.visible_en_catalogo === 'boolean' ? f.visible_en_catalogo : null,
      latitud: num(f.latitud),
      longitud: num(f.longitud),
      fotoUrl: texto(f.foto_url),
      usuarioId: texto(f.usuario_id),
      nit: texto(f.nit),
    };
  }

  async actualizarLavadero(
    id: string,
    datos: {
      nombre?: string;
      nit?: string;
      direccion?: string;
      telefono?: string;
      horarios?: string;
      latitud?: number;
      longitud?: number;
      fotoUrl?: string;
      estado?: string;
      visibleEnCatalogo?: boolean;
    },
  ): Promise<LavaderoListado | null> {
    const campos: Record<string, unknown> = {};
    if (datos.nombre !== undefined) campos.nombre = datos.nombre;
    if (datos.nit !== undefined) campos.nit = datos.nit;
    if (datos.direccion !== undefined) campos.direccion = datos.direccion;
    if (datos.telefono !== undefined) campos.telefono = datos.telefono;
    if (datos.horarios !== undefined) campos.horarios = datos.horarios;
    if (datos.latitud !== undefined) campos.latitud = datos.latitud;
    if (datos.longitud !== undefined) campos.longitud = datos.longitud;
    if (datos.fotoUrl !== undefined) campos.foto_url = datos.fotoUrl;
    if (datos.estado !== undefined) campos.estado = datos.estado;
    if (datos.visibleEnCatalogo !== undefined) campos.visible_en_catalogo = datos.visibleEnCatalogo;

    const { data, error } = await this.db
      .from('lavaderos')
      .update(campos)
      .eq('id', id)
      .select('id, nombre, direccion, telefono, estado, horarios, visible_en_catalogo, latitud, longitud, foto_url, usuario_id, nit')
      .maybeSingle();

    if (error) this.fallo('actualizar lavadero', error);
    if (!data) return null;
    const f = data as Fila;
    return {
      id: String(f.id),
      nombre: texto(f.nombre) ?? '',
      direccion: texto(f.direccion),
      telefono: texto(f.telefono),
      estado: texto(f.estado),
      horarios: texto(f.horarios),
      visibleEnCatalogo: typeof f.visible_en_catalogo === 'boolean' ? f.visible_en_catalogo : null,
      latitud: num(f.latitud),
      longitud: num(f.longitud),
      fotoUrl: texto(f.foto_url),
      usuarioId: texto(f.usuario_id),
      nit: texto(f.nit),
    };
  }

  async listarTiposPorLavadero(lavaderoId: string): Promise<TipoLavadoAdminDto[]> {
    const { data, error } = await this.db
      .from('tipos_lavado')
      .select('id, nombre, descripcion, precio_base, duracion_minutos, lavadero_id, activo')
      .eq('lavadero_id', lavaderoId)
      .order('precio_base', { ascending: true });

    if (error) this.fallo('tipos de lavado de lavadero', error);
    const filas = (data ?? []) as Fila[];
    return filas.map((f) => ({
      id: String(f.id),
      nombre: texto(f.nombre) ?? '',
      descripcion: texto(f.descripcion) ?? '',
      precioBase: num(f.precio_base) ?? 0,
      duracionMinutos: num(f.duracion_minutos) ?? 45,
      lavaderoId: String(f.lavadero_id),
      activo: typeof f.activo === 'boolean' ? f.activo : true,
    }));
  }

  async crearTipoLavado(
    lavaderoId: string,
    datos: {
      nombre: string;
      descripcion?: string;
      precioBase: number;
      duracionMinutos: number;
      activo?: boolean;
    },
  ): Promise<TipoLavadoAdminDto> {
    const { data, error } = await this.db
      .from('tipos_lavado')
      .insert({
        lavadero_id: lavaderoId,
        nombre: datos.nombre,
        descripcion: datos.descripcion ?? '',
        precio_base: datos.precioBase,
        duracion_minutos: datos.duracionMinutos,
        activo: datos.activo ?? true,
      })
      .select('id, nombre, descripcion, precio_base, duracion_minutos, lavadero_id, activo')
      .single();

    if (error) this.fallo('crear tipo de lavado', error);
    const f = data as Fila;
    return {
      id: String(f.id),
      nombre: texto(f.nombre) ?? '',
      descripcion: texto(f.descripcion) ?? '',
      precioBase: num(f.precio_base) ?? 0,
      duracionMinutos: num(f.duracion_minutos) ?? 45,
      lavaderoId: String(f.lavadero_id),
      activo: typeof f.activo === 'boolean' ? f.activo : true,
    };
  }

  async actualizarTipoLavado(
    lavaderoId: string,
    tipoId: string,
    datos: {
      nombre?: string;
      descripcion?: string;
      precioBase?: number;
      duracionMinutos?: number;
      activo?: boolean;
    },
  ): Promise<TipoLavadoAdminDto | null> {
    const campos: Record<string, unknown> = {};
    if (datos.nombre !== undefined) campos.nombre = datos.nombre;
    if (datos.descripcion !== undefined) campos.descripcion = datos.descripcion;
    if (datos.precioBase !== undefined) campos.precio_base = datos.precioBase;
    if (datos.duracionMinutos !== undefined) campos.duracion_minutos = datos.duracionMinutos;
    if (datos.activo !== undefined) campos.activo = datos.activo;

    const { data, error } = await this.db
      .from('tipos_lavado')
      .update(campos)
      .eq('id', tipoId)
      .eq('lavadero_id', lavaderoId)
      .select('id, nombre, descripcion, precio_base, duracion_minutos, lavadero_id, activo')
      .maybeSingle();

    if (error) this.fallo('actualizar tipo de lavado', error);
    if (!data) return null;
    const f = data as Fila;
    return {
      id: String(f.id),
      nombre: texto(f.nombre) ?? '',
      descripcion: texto(f.descripcion) ?? '',
      precioBase: num(f.precio_base) ?? 0,
      duracionMinutos: num(f.duracion_minutos) ?? 45,
      lavaderoId: String(f.lavadero_id),
      activo: typeof f.activo === 'boolean' ? f.activo : true,
    };
  }

  async eliminarTipoLavado(lavaderoId: string, tipoId: string): Promise<void> {
    const { error } = await this.db
      .from('tipos_lavado')
      .delete()
      .eq('id', tipoId)
      .eq('lavadero_id', lavaderoId);

    if (error) this.fallo('eliminar tipo de lavado', error);
  }

  async obtenerDatosBancariosLavadero(lavaderoId: string): Promise<any | null> {
    const { data: lavadero } = await this.db.from('lavaderos').select('id, usuario_id').eq('id', lavaderoId).maybeSingle();
    if (!lavadero) return null;

    let query = this.db.from('datos_bancarios').select('*');
    if (lavadero.usuario_id) {
      query = query.eq('usuario_id', lavadero.usuario_id);
    } else {
      query = query.eq('lavadero_id', lavaderoId);
    }
    const { data, error } = await query.maybeSingle();
    if (error || !data) return null;
    return {
      id: data.id,
      titularNombre: data.titular_nombre,
      tipoDocumento: data.tipo_documento,
      numeroDocumento: data.numero_documento,
      banco: data.banco,
      tipoCuenta: data.tipo_cuenta,
      numeroCuentaMascara: data.numero_cuenta_mascara,
      correoNotificacion: data.correo_notificacion,
      estadoVerificacion: data.estado_verificacion,
      tieneCertificacion: Boolean(data.certificacion_bancaria_path),
    };
  }

  async guardarDatosBancariosLavadero(
    lavaderoId: string,
    datos: {
      titularNombre: string;
      tipoDocumento: string;
      numeroDocumento: string;
      banco: string;
      tipoCuenta: string;
      numeroCuenta: string;
      correoNotificacion?: string;
    },
  ): Promise<any> {
    const { data: lavadero, error: errLav } = await this.db.from('lavaderos').select('id, usuario_id').eq('id', lavaderoId).maybeSingle();
    if (errLav || !lavadero) throw new NotFoundException('Lavadero no encontrado');

    const limpia = datos.numeroCuenta.trim();
    const enc = this.crypto.encriptar(limpia);
    const mascara = this.crypto.enmascarar(limpia);
    const email = (datos.correoNotificacion || '').trim().toLowerCase() || 'contacto@lavadero.com';

    const payload: Record<string, unknown> = {
      rol: 'lavadero',
      titular_nombre: datos.titularNombre.trim(),
      tipo_documento: datos.tipoDocumento,
      numero_documento: datos.numeroDocumento.trim(),
      banco: datos.banco,
      tipo_cuenta: datos.tipoCuenta,
      numero_cuenta_enc: enc,
      numero_cuenta_mascara: mascara,
      correo_notificacion: email,
      estado_verificacion: 'aprobado',
      updated_at: new Date().toISOString(),
    };

    if (lavadero.usuario_id) {
      payload.usuario_id = lavadero.usuario_id;
      const { data, error } = await this.db
        .from('datos_bancarios')
        .upsert(payload, { onConflict: 'usuario_id' })
        .select('id, titular_nombre, tipo_documento, numero_documento, banco, tipo_cuenta, numero_cuenta_mascara, correo_notificacion, estado_verificacion')
        .single();
      if (error) this.fallo('guardar datos bancarios', error);
      return data;
    } else {
      payload.lavadero_id = lavaderoId;
      payload.usuario_id = null;

      const { data: existente } = await this.db
        .from('datos_bancarios')
        .select('id')
        .eq('lavadero_id', lavaderoId)
        .maybeSingle();

      let op;
      if (existente?.id) {
        op = await this.db
          .from('datos_bancarios')
          .update(payload)
          .eq('id', existente.id)
          .select('id, titular_nombre, tipo_documento, numero_documento, banco, tipo_cuenta, numero_cuenta_mascara, correo_notificacion, estado_verificacion')
          .single();
      } else {
        op = await this.db
          .from('datos_bancarios')
          .insert(payload)
          .select('id, titular_nombre, tipo_documento, numero_documento, banco, tipo_cuenta, numero_cuenta_mascara, correo_notificacion, estado_verificacion')
          .single();
      }

      if (op.error) {
        this.logger.error(`Error guardando datos bancarios lavadero ${lavaderoId}: ${op.error.message || op.error.code}`);
        this.fallo('guardar datos bancarios', op.error);
      }
      return op.data;
    }
  }

  async listarDevoluciones(filtro?: FiltroDevolucionesAdmin): Promise<SolicitudDevolucionAdmin[]> {
    try {
      let query = this.db
        .from('solicitudes_devolucion')
        .select('*')
        .order('created_at', { ascending: false });

      if (filtro?.estado && filtro.estado !== 'todos') {
        query = query.eq('estado', filtro.estado);
      }

      if (filtro?.busqueda && filtro.busqueda.trim()) {
        const term = filtro.busqueda.trim();
        const termLimpio = term.replace(/[,()]/g, '');
        if (termLimpio) {
          query = query.or(`radicado.ilike.%${termLimpio}%,titular_nombre.ilike.%${termLimpio}%,numero_documento.ilike.%${termLimpio}%`);
        }
      }

      const { data, error } = await query;
      if (error || !data) return [];

      return (data as Fila[]).map((row) => this.mapearSolicitudDevolucion(row));
    } catch {
      return [];
    }
  }

  async obtenerDevolucionPorId(id: string): Promise<SolicitudDevolucionAdmin | null> {
    try {
      const { data, error } = await this.db
        .from('solicitudes_devolucion')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (error || !data) return null;
      return this.mapearSolicitudDevolucion(data as Fila);
    } catch {
      return null;
    }
  }

  async gestionarDevolucion(
    id: string,
    datos: {
      estado: 'en_proceso' | 'reembolsado' | 'rechazado';
      referenciaTransferencia?: string | null;
      comprobanteUrl?: string | null;
      motivoRechazo?: string | null;
      gestionadoPor: string;
    },
  ): Promise<SolicitudDevolucionAdmin> {
    const ahora = new Date().toISOString();
    const updatePayload: Record<string, unknown> = {
      estado: datos.estado,
      gestionado_por: datos.gestionadoPor,
      gestionado_at: ahora,
      updated_at: ahora,
    };

    if (datos.estado === 'reembolsado') {
      updatePayload.referencia_transferencia = datos.referenciaTransferencia ?? null;
      if (datos.comprobanteUrl) {
        updatePayload.comprobante_url = datos.comprobanteUrl;
      }
    } else if (datos.estado === 'rechazado') {
      updatePayload.motivo_rechazo = datos.motivoRechazo ?? null;
    }

    const { data, error } = await this.db
      .from('solicitudes_devolucion')
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`Error actualizando devolución: ${error?.message}`);
    }

    // Si se marcó reembolsado, actualizar el servicio estado_pago = 'reembolsado'
    if (datos.estado === 'reembolsado' && data.servicio_id) {
      await this.db
        .from('servicios')
        .update({ estado_pago: 'reembolsado', updated_at: ahora })
        .eq('id', data.servicio_id);
    }

    return this.mapearSolicitudDevolucion(data as Fila);
  }

  private mapearSolicitudDevolucion(row: Fila): SolicitudDevolucionAdmin {
    let numeroCuenta = texto(row.numero_cuenta_mascara) || '****';
    const enc = texto(row.numero_cuenta_enc);
    if (enc) {
      try {
        numeroCuenta = this.crypto.descifrar(enc);
      } catch {
        numeroCuenta = texto(row.numero_cuenta_mascara) || '****';
      }
    }

    return {
      id: String(row.id),
      radicado: String(row.radicado),
      servicioId: String(row.servicio_id),
      clienteId: String(row.cliente_id),
      usuarioId: String(row.usuario_id),
      montoPagado: Number(row.monto_pagado ?? 0),
      esCancelacionTardia: Boolean(row.es_cancelacion_tardia),
      porcentajePenalizacion: Number(row.porcentaje_penalizacion ?? 0),
      montoPenalizacion: Number(row.monto_penalizacion ?? 0),
      montoADevolver: Number(row.monto_a_devolver ?? 0),
      motivoCancelacion: texto(row.motivo_cancelacion),
      titularNombre: String(row.titular_nombre ?? ''),
      tipoDocumento: String(row.tipo_documento ?? 'CC'),
      numeroDocumento: String(row.numero_documento ?? ''),
      banco: String(row.banco ?? ''),
      tipoCuenta: String(row.tipo_cuenta ?? 'Ahorros'),
      numeroCuenta,
      numeroCuentaMascara: String(row.numero_cuenta_mascara ?? ''),
      correoNotificacion: String(row.correo_notificacion ?? ''),
      estado: String(row.estado ?? 'pendiente'),
      motivoRechazo: texto(row.motivo_rechazo),
      referenciaTransferencia: texto(row.referencia_transferencia),
      comprobanteUrl: texto(row.comprobante_url),
      gestionadoPor: texto(row.gestionado_por),
      gestionadoAt: texto(row.gestionado_at),
      createdAt: String(row.created_at ?? ''),
      updatedAt: String(row.updated_at ?? ''),
    };
  }

  // =========================================================================
  // HU41: Auditoría de Cuentas Bancarias, Nómina Conductores y Lavaderos
  // =========================================================================

  async listarCuentasBancarias(filtro?: { estado?: string; rol?: string; busqueda?: string }): Promise<CuentaBancariaAdmin[]> {
    let query = this.db
      .from('datos_bancarios')
      .select('*')
      .order('created_at', { ascending: false });

    if (filtro?.estado && filtro.estado !== 'todos') {
      query = query.eq('estado_verificacion', filtro.estado);
    }

    if (filtro?.rol && filtro.rol !== 'todos') {
      query = query.eq('rol', filtro.rol);
    }

    if (filtro?.busqueda && filtro.busqueda.trim()) {
      const term = filtro.busqueda.replace(/[,()%"']/g, '').trim();
      if (term) {
        query = query.or(`titular_nombre.ilike.%${term}%,numero_documento.ilike.%${term}%,banco.ilike.%${term}%`);
      }
    }

    const { data, error } = await query;
    if (error || !data) return [];

    return (data as any[]).map((row) => {
      let numeroCuenta = row.numero_cuenta_mascara || '****';
      if (row.numero_cuenta_enc) {
        try {
          numeroCuenta = this.crypto.descifrar(row.numero_cuenta_enc);
        } catch {
          numeroCuenta = row.numero_cuenta_mascara || '****';
        }
      }

      return {
        id: row.id,
        usuarioId: row.usuario_id,
        lavaderoId: row.lavadero_id,
        rol: row.rol,
        titularNombre: row.titular_nombre,
        tipoDocumento: row.tipo_documento,
        numeroDocumento: row.numero_documento,
        banco: row.banco,
        tipoCuenta: row.tipo_cuenta,
        numeroCuenta,
        numeroCuentaMascara: row.numero_cuenta_mascara || '****',
        correoNotificacion: row.correo_notificacion,
        tieneCertificacion: Boolean(row.certificacion_bancaria_path),
        certificacionPath: row.certificacion_bancaria_path,
        estadoVerificacion: row.estado_verificacion,
        motivoRechazo: row.motivo_rechazo,
        verificadoPor: row.verificado_por ?? null,
        verificadoAt: row.verificado_at ?? null,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    });
  }

  async obtenerUrlCertificadoBancario(cuentaId: string): Promise<string | null> {
    const { data: cuenta } = await this.db
      .from('datos_bancarios')
      .select('certificacion_bancaria_path')
      .eq('id', cuentaId)
      .maybeSingle();

    if (!cuenta?.certificacion_bancaria_path) return null;

    const { data: urlData, error } = await this.db.storage
      .from('certificaciones-bancarias')
      .createSignedUrl(cuenta.certificacion_bancaria_path, 600); // 10 minutos

    if (error || !urlData?.signedUrl) return null;
    return urlData.signedUrl;
  }

  async aprobarCuentaBancaria(cuentaId: string, adminId: string): Promise<CuentaBancariaAdmin> {
    const ahora = new Date().toISOString();
    const { data, error } = await this.db
      .from('datos_bancarios')
      .update({
        estado_verificacion: 'aprobado',
        motivo_rechazo: null,
        verificado_por: adminId,
        verificado_at: ahora,
        updated_at: ahora,
      })
      .eq('id', cuentaId)
      .select('*')
      .single();

    if (error) this.fallo('aprobar cuenta bancaria', error);

    // Reactivar disponibilidad operativa tras aprobación de datos bancarios (HU41)
    if (data.rol === 'conductor' && data.usuario_id) {
      const { error: errCond } = await this.db
        .from('conductores')
        .update({ estado_disponibilidad: 'disponible' })
        .eq('user_id', data.usuario_id);
      if (errCond) {
        this.logger.warn(`No se pudo reactivar disponibilidad de conductor ${data.usuario_id}: ${errCond.message}`);
      }
    } else if (data.rol === 'lavadero') {
      let queryLav = this.db.from('lavaderos').update({ estado: 'activo', visible_en_catalogo: true });
      if (data.lavadero_id) {
        queryLav = queryLav.eq('id', data.lavadero_id);
      } else if (data.usuario_id) {
        queryLav = queryLav.eq('usuario_id', data.usuario_id);
      }
      const { error: errLav } = await queryLav;
      if (errLav) {
        this.logger.warn(`No se pudo reactivar lavadero tras aprobación bancaria: ${errLav.message}`);
      }
    }

    let numeroCuenta = data.numero_cuenta_mascara || '****';
    if (data.numero_cuenta_enc) {
      try {
        numeroCuenta = this.crypto.descifrar(data.numero_cuenta_enc);
      } catch {
        numeroCuenta = data.numero_cuenta_mascara || '****';
      }
    }

    return {
      id: data.id,
      usuarioId: data.usuario_id,
      lavaderoId: data.lavadero_id,
      rol: data.rol,
      titularNombre: data.titular_nombre,
      tipoDocumento: data.tipo_documento,
      numeroDocumento: data.numero_documento,
      banco: data.banco,
      tipoCuenta: data.tipo_cuenta,
      numeroCuenta,
      numeroCuentaMascara: data.numero_cuenta_mascara || '****',
      correoNotificacion: data.correo_notificacion,
      tieneCertificacion: Boolean(data.certificacion_bancaria_path),
      certificacionPath: data.certificacion_bancaria_path,
      estadoVerificacion: data.estado_verificacion,
      motivoRechazo: data.motivo_rechazo,
      verificadoPor: data.verificado_por ?? null,
      verificadoAt: data.verificado_at ?? null,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  async rechazarCuentaBancaria(cuentaId: string, motivo: string, adminId: string): Promise<CuentaBancariaAdmin> {
    const ahora = new Date().toISOString();
    const { data, error } = await this.db
      .from('datos_bancarios')
      .update({
        estado_verificacion: 'rechazado',
        motivo_rechazo: motivo,
        verificado_por: adminId,
        verificado_at: ahora,
        updated_at: ahora,
      })
      .eq('id', cuentaId)
      .select('*')
      .single();

    if (error) this.fallo('rechazar cuenta bancaria', error);

    // Desactivar proactivamente la disponibilidad operativa al rechazar la cuenta bancaria
    if (data.rol === 'conductor' && data.usuario_id) {
      const { error: errCond } = await this.db
        .from('conductores')
        .update({ estado_disponibilidad: 'inactivo' })
        .eq('user_id', data.usuario_id);
      if (errCond) {
        this.logger.warn(`No se pudo desactivar disponibilidad de conductor ${data.usuario_id}: ${errCond.message}`);
      }
    } else if (data.rol === 'lavadero') {
      let queryLav = this.db.from('lavaderos').update({ estado: 'inactivo', visible_en_catalogo: false });
      if (data.lavadero_id) {
        queryLav = queryLav.eq('id', data.lavadero_id);
      } else if (data.usuario_id) {
        queryLav = queryLav.eq('usuario_id', data.usuario_id);
      }
      const { error: errLav } = await queryLav;
      if (errLav) {
        this.logger.warn(`No se pudo desactivar lavadero tras rechazo bancario: ${errLav.message}`);
      }
    }

    let numeroCuenta = data.numero_cuenta_mascara || '****';
    if (data.numero_cuenta_enc) {
      try {
        numeroCuenta = this.crypto.descifrar(data.numero_cuenta_enc);
      } catch {
        numeroCuenta = data.numero_cuenta_mascara || '****';
      }
    }

    return {
      id: data.id,
      usuarioId: data.usuario_id,
      lavaderoId: data.lavadero_id,
      rol: data.rol,
      titularNombre: data.titular_nombre,
      tipoDocumento: data.tipo_documento,
      numeroDocumento: data.numero_documento,
      banco: data.banco,
      tipoCuenta: data.tipo_cuenta,
      numeroCuenta,
      numeroCuentaMascara: data.numero_cuenta_mascara || '****',
      correoNotificacion: data.correo_notificacion,
      tieneCertificacion: Boolean(data.certificacion_bancaria_path),
      certificacionPath: data.certificacion_bancaria_path,
      estadoVerificacion: data.estado_verificacion,
      motivoRechazo: data.motivo_rechazo,
      verificadoPor: data.verificado_por ?? null,
      verificadoAt: data.verificado_at ?? null,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  async listarNominaConductores(periodo?: string): Promise<ResumenNominaConductores> {
    const periodoActual = periodo || new Date().toISOString().slice(0, 7); // 'YYYY-MM'

    // 1. Obtener conductores activos de planta (excluyendo cuentas eliminadas o rechazadas)
    const { data: conductores, error: errCond } = await this.db
      .from('conductores')
      .select('id, user_id, nombre, apellido, cedula, salario_base_mensual, estado_verificacion, estado_disponibilidad')
      .neq('nombre', 'Cuenta')
      .neq('estado_verificacion', 'rechazado');

    if (errCond) this.fallo('listar conductores nómina', errCond);

    // 2. Obtener cuentas bancarias de conductores
    const { data: cuentas } = await this.db
      .from('datos_bancarios')
      .select('*')
      .eq('rol', 'conductor');

    const cuentasMap = new Map((cuentas || []).map((c: any) => [c.usuario_id, c]));

    // 3. Obtener registro de nómina si ya fue liquidado para este periodo
    const { data: nominasExistentes } = await this.db
      .from('nominas_conductores')
      .select('*')
      .eq('periodo', periodoActual);

    const nominasMap = new Map((nominasExistentes || []).map((n: any) => [n.conductor_id, n]));

    const items = (conductores || []).map((cond: any) => {
      const cuenta = cuentasMap.get(cond.user_id);
      const nominaPeriodo = nominasMap.get(cond.id);
      const salarioBase = Number(cond.salario_base_mensual ?? 1300000.0);
      const bonificaciones = Number(nominaPeriodo?.bonificaciones ?? 0);
      const deducciones = Number(nominaPeriodo?.deducciones ?? 0);
      const totalNeto = Number(nominaPeriodo?.total_neto ?? salarioBase + bonificaciones - deducciones);

      const numeroCuentaMascara = cuenta?.numero_cuenta_mascara || (cuenta?.numero_cuenta_enc ? '****' : 'Sin registrar');
      let numeroCuenta = numeroCuentaMascara;
      if (cuenta?.numero_cuenta_enc) {
        try {
          numeroCuenta = this.crypto.descifrar(cuenta.numero_cuenta_enc);
        } catch {
          numeroCuenta = numeroCuentaMascara;
        }
      }

      return {
        conductorId: cond.id,
        userId: cond.user_id,
        nombreCompleto: `${cond.nombre ?? ''} ${cond.apellido ?? ''}`.trim() || 'Conductor',
        cedula: cond.cedula,
        salarioBase,
        bonificaciones,
        deducciones,
        totalNeto,
        periodo: periodoActual,
        estadoNomina: nominaPeriodo ? nominaPeriodo.estado : 'pendiente',
        fechaPago: nominaPeriodo?.fecha_pago ?? null,
        comprobanteReferencia: nominaPeriodo?.comprobante_referencia ?? null,
        banco: cuenta?.banco ?? 'Sin banco',
        tipoCuenta: cuenta?.tipo_cuenta ?? 'N/A',
        numeroCuenta,
        numeroCuentaMascara,
        cuentaAprobada: cuenta?.estado_verificacion === 'aprobado',
      };
    });

    const totalDispersar = items.reduce((acc, curr) => acc + (curr.estadoNomina === 'pendiente' && curr.cuentaAprobada ? curr.totalNeto : 0), 0);
    const totalDispersado = items.reduce((acc, curr) => acc + (curr.estadoNomina === 'pagado' ? curr.totalNeto : 0), 0);

    return {
      periodo: periodoActual,
      totalConductores: items.length,
      conductoresConCuentaAprobada: items.filter((i) => i.cuentaAprobada).length,
      totalDispersar,
      totalDispersado,
      items,
    };
  }

  async dispersarNominaConductor(periodo: string, referencia: string, adminId: string): Promise<DispersarNominaResultado> {
    const ahora = new Date().toISOString();
    const resumen = await this.listarNominaConductores(periodo);

    const pendientes = resumen.items.filter((i: any) => i.estadoNomina === 'pendiente' && i.cuentaAprobada);
    if (!pendientes.length) {
      throw new BadRequestException('No hay conductores con cuenta aprobada pendientes de dispersión para este periodo.');
    }

    const inserts = pendientes.map((item: any) => ({
      conductor_id: item.conductorId,
      periodo,
      salario_base: item.salarioBase,
      bonificaciones: item.bonificaciones,
      deducciones: item.deducciones,
      total_neto: item.totalNeto,
      banco: item.banco,
      tipo_cuenta: item.tipoCuenta,
      numero_cuenta_mascara: item.numeroCuentaMascara,
      estado: 'pagado',
      comprobante_referencia: referencia,
      fecha_pago: ahora,
      admin_id: adminId,
    }));

    const { data, error } = await this.db
      .from('nominas_conductores')
      .upsert(inserts, { onConflict: 'conductor_id,periodo' })
      .select('*');

    if (error) this.fallo('dispersar nómina de conductores', error);
    return { procesados: data?.length ?? 0, periodo, referencia, fechaPago: ahora };
  }

  async listarLiquidacionLavaderos(desde?: string, hasta?: string): Promise<ResumenLiquidacionLavaderos> {
    // 1. Obtener lavaderos
    const { data: lavaderos, error: errLav } = await this.db
      .from('lavaderos')
      .select('id, nombre, direccion, nit, telefono, usuario_id, estado');

    if (errLav) this.fallo('listar lavaderos liquidación', errLav);

    // 2. Cuentas bancarias de lavaderos
    const { data: cuentas } = await this.db
      .from('datos_bancarios')
      .select('*')
      .eq('rol', 'lavadero');

    const cuentasMap = new Map();
    for (const c of cuentas || []) {
      if (c.usuario_id) cuentasMap.set(c.usuario_id, c);
      if (c.lavadero_id) cuentasMap.set(c.lavadero_id, c);
    }

    // 3. Liquidaciones de servicios de lavadero (paginación defensiva por lotes)
    const liquidaciones = await this.leerTodo('liquidaciones lavaderos', (a, b) => {
      let q = this.db
        .from('liquidaciones_servicio')
        .select('id, servicio_id, monto_neto_lavadero, estado_pago_lavadero, lavadero_id, created_at')
        .order('created_at', { ascending: true })
        .range(a, b);

      if (desde) q = q.gte('created_at', desde);
      if (hasta) q = q.lte('created_at', `${hasta}T23:59:59.999Z`);
      return q;
    });

    // Agrupar liquidaciones por lavadero_id
    const lavaderosStats = new Map<string, { totalServicios: number; pendientesMonto: number; liquidadosMonto: number; pendientesIds: string[] }>();
    for (const l of lavaderos || []) {
      lavaderosStats.set(l.id, { totalServicios: 0, pendientesMonto: 0, liquidadosMonto: 0, pendientesIds: [] });
    }

    for (const liq of liquidaciones || []) {
      const lavId = String(liq.lavadero_id ?? '');
      const stat = lavaderosStats.get(lavId);
      if (stat) {
        stat.totalServicios += 1;
        const monto = Number(liq.monto_neto_lavadero ?? 0);
        if (liq.estado_pago_lavadero === 'liquidado') {
          stat.liquidadosMonto += monto;
        } else {
          stat.pendientesMonto += monto;
          stat.pendientesIds.push(String(liq.id));
        }
      }
    }

    const items = (lavaderos || []).map((lav: any) => {
      const cuenta = cuentasMap.get(lav.id) || (lav.usuario_id ? cuentasMap.get(lav.usuario_id) : null);
      const stats = lavaderosStats.get(lav.id)!;

      const numeroCuentaMascara = cuenta?.numero_cuenta_mascara || (cuenta?.numero_cuenta_enc ? '****' : 'Sin registrar');
      let numeroCuenta = numeroCuentaMascara;
      if (cuenta?.numero_cuenta_enc) {
        try {
          numeroCuenta = this.crypto.descifrar(cuenta.numero_cuenta_enc);
        } catch {
          numeroCuenta = numeroCuentaMascara;
        }
      }

      return {
        lavaderoId: lav.id,
        nombre: lav.nombre,
        direccion: lav.direccion,
        nit: lav.nit,
        telefono: lav.telefono,
        estado: lav.estado,
        totalServiciosAtendidos: stats.totalServicios,
        montoPendiente: stats.pendientesMonto,
        montoLiquidado: stats.liquidadosMonto,
        pendientesLiquidacionIds: stats.pendientesIds,
        banco: cuenta?.banco ?? 'Sin banco',
        tipoCuenta: cuenta?.tipo_cuenta ?? 'N/A',
        numeroCuenta,
        numeroCuentaMascara,
        cuentaAprobada: cuenta?.estado_verificacion === 'aprobado',
      };
    });

    const granTotalPendiente = items.reduce((acc, curr) => acc + curr.montoPendiente, 0);
    const granTotalLiquidado = items.reduce((acc, curr) => acc + curr.montoLiquidado, 0);

    return {
      desde: desde || null,
      hasta: hasta || null,
      totalLavaderos: items.length,
      granTotalPendiente,
      granTotalLiquidado,
      items,
    };
  }

  async dispersarLiquidacionLavadero(lavaderoId: string, referencia: string, periodoNomina?: string): Promise<DispersarLiquidacionLavaderoResultado> {
    const ahora = new Date().toISOString();
    const { data: pendientes, error: errFind } = await this.db
      .from('liquidaciones_servicio')
      .select('id')
      .eq('lavadero_id', lavaderoId)
      .eq('estado_pago_lavadero', 'pendiente');

    if (errFind || !pendientes?.length) {
      throw new BadRequestException('No hay liquidaciones pendientes para este lavadero.');
    }

    const ids = pendientes.map((p) => p.id);
    const { error: errUpd } = await this.db
      .from('liquidaciones_servicio')
      .update({
        estado_pago_lavadero: 'liquidado',
        liquidado_at: ahora,
        periodo_nomina: periodoNomina || `LIQ-${ahora.slice(0, 10)}-${referencia.slice(0, 8)}`,
        updated_at: ahora,
      })
      .in('id', ids);

    if (errUpd) this.fallo('dispersar liquidación lavadero', errUpd);
    return { lavaderoId, serviciosLiquidados: ids.length, referencia, fechaPago: ahora };
  }
}
