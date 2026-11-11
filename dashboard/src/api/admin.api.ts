import { apiFetch } from '../lib/apiClient';
import type {
  ActualizarLavaderoAdminInput,
  ActualizarTipoLavadoAdminInput,
  AlertaDto,
  ClienteListado,
  ConductorEnVivoDto,
  ConductorListado,
  CrearLavaderoAdminInput,
  CrearTipoLavadoAdminInput,
  DatosBancariosLavaderoAdmin,
  GuardarDatosBancariosLavaderoInput,
  HistorialChatAdminRespuesta,
  LavaderoListado,
  MetricasDashboardDto,
  PaginaDto,
  ServicioDetalleAdmin,
  ServicioListado,
  TelemetriaServicioDto,
  TipoAlerta,
  TipoLavadoAdmin,
  TrazabilidadAdminRespuesta,
  VehiculoListado,
  EstadoPqrs,
  FiltroPqrs,
  PqrsDetalleAdmin,
  DevolucionAdminDto,
  GestionarDevolucionDto,
  CuentaBancariaAdminDto,
  ResumenNominaConductoresDto,
  ResumenLiquidacionLavaderosDto,
} from './tipos';


export const adminApi = {
  // Confirmar que el usuario autenticado tiene acceso de administrador
  verificarSesion: () =>
    apiFetch<{ id: string; email: string; administrador: boolean }>('/admin/dashboard/sesion'),

  // KPIs y métricas consolidadas
  getMetricas: (desde?: string, hasta?: string) => {
    const params = new URLSearchParams();
    if (desde) params.append('desde', desde);
    if (hasta) params.append('hasta', hasta);
    const qs = params.toString();
    return apiFetch<MetricasDashboardDto>(`/admin/dashboard/metricas${qs ? `?${qs}` : ''}`);
  },

  // Centro de alertas
  getAlertas: (tipo?: TipoAlerta) => {
    const params = new URLSearchParams();
    if (tipo) params.append('tipo', tipo);
    const qs = params.toString();
    return apiFetch<{ items: AlertaDto[]; total: number }>(`/admin/dashboard/alertas${qs ? `?${qs}` : ''}`);
  },

  // Servicios
  getServicios: (filtro: {
    estado?: string;
    desde?: string;
    hasta?: string;
    cliente?: string;
    conductor?: string;
    placa?: string;
    fecha?: string;
    page?: number;
    limit?: number;
  } = {}) => {
    const params = new URLSearchParams();
    if (filtro.estado) params.append('estado', filtro.estado);
    if (filtro.desde) params.append('desde', filtro.desde);
    if (filtro.hasta) params.append('hasta', filtro.hasta);
    if (filtro.cliente) params.append('cliente', filtro.cliente);
    if (filtro.conductor) params.append('conductor', filtro.conductor);
    if (filtro.placa) params.append('placa', filtro.placa);
    if (filtro.fecha) params.append('fecha', filtro.fecha);
    if (filtro.page) params.append('page', String(filtro.page));
    if (filtro.limit) params.append('limit', String(filtro.limit));
    const qs = params.toString();
    return apiFetch<PaginaDto<ServicioListado>>(`/admin/servicios${qs ? `?${qs}` : ''}`);
  },

  getServicioDetalle: (id: string) =>
    apiFetch<ServicioDetalleAdmin>(`/admin/servicios/${id}`),

  // Línea de tiempo de estados
  getServicioTrazabilidad: (id: string) =>
    apiFetch<TrazabilidadAdminRespuesta>(`/admin/servicios/${id}/trazabilidad`),

  // Historial de mensajes en caso de disputa
  getServicioChat: (id: string) =>
    apiFetch<HistorialChatAdminRespuesta>(`/admin/servicios/${id}/chat`),

  // Telemetría de IA: escaneo, rostro, daños y comparativo
  getServicioTelemetria: (id: string) =>
    apiFetch<TelemetriaServicioDto>(`/admin/servicios/${id}/telemetria`),

  // Conductores
  getConductores: (filtro: { estado?: string; page?: number; limit?: number; buscar?: string; disponibilidad?: string } = {}) => {
    const params = new URLSearchParams();
    if (filtro.estado) params.append('estado', filtro.estado);
    if (filtro.disponibilidad) params.append('disponibilidad', filtro.disponibilidad);
    if (filtro.buscar) params.append('buscar', filtro.buscar);
    if (filtro.page) params.append('page', String(filtro.page));
    if (filtro.limit) params.append('limit', String(filtro.limit));
    const qs = params.toString();
    return apiFetch<PaginaDto<ConductorListado>>(`/admin/conductores${qs ? `?${qs}` : ''}`);
  },

  // HUM3: Monitoreo en vivo de conductores disponibles
  getConductoresEnVivo: () =>
    apiFetch<ConductorEnVivoDto[]>('/admin/conductores/en-vivo'),

  getConductorDetalle: (id: string) =>
    apiFetch<ConductorListado>(`/admin/conductores/${id}`),

  actualizarEstadoConductor: (id: string, nuevoEstado: 'verificado' | 'aprobado' | 'pendiente' | 'rechazado') =>
    apiFetch<ConductorListado>(`/admin/conductores/${id}/estado`, {
      method: 'PATCH',
      body: JSON.stringify({ estado: nuevoEstado }),
    }),

  // Clientes
  getClientes: (
    filtro: { page?: number; limit?: number; buscar?: string; estado?: string } | number = 1,
    limit?: number,
  ) => {
    const params = new URLSearchParams();
    if (typeof filtro === 'number') {
      params.append('page', String(filtro));
      if (limit) params.append('limit', String(limit));
    } else {
      if (filtro.page) params.append('page', String(filtro.page));
      if (filtro.limit) params.append('limit', String(filtro.limit));
      if (filtro.buscar) params.append('buscar', filtro.buscar);
      if (filtro.estado) params.append('estado', filtro.estado);
    }
    const qs = params.toString();
    return apiFetch<PaginaDto<ClienteListado>>(`/admin/clientes${qs ? `?${qs}` : ''}`);
  },

  actualizarEstadoCliente: (id: string, verificado: boolean) =>
    apiFetch<ClienteListado>(`/admin/clientes/${id}/estado`, {
      method: 'PATCH',
      body: JSON.stringify({ verificado }),
    }),

  // Vehículos
  getVehiculos: (
    filtro: { page?: number; limit?: number; buscar?: string } | number = 1,
    limit?: number,
  ) => {
    const params = new URLSearchParams();
    if (typeof filtro === 'number') {
      params.append('page', String(filtro));
      if (limit) params.append('limit', String(limit));
    } else {
      if (filtro.page) params.append('page', String(filtro.page));
      if (filtro.limit) params.append('limit', String(filtro.limit));
      if (filtro.buscar) params.append('buscar', filtro.buscar);
    }
    const qs = params.toString();
    return apiFetch<PaginaDto<VehiculoListado>>(`/admin/vehiculos${qs ? `?${qs}` : ''}`);
  },

  // Lavaderos
  getLavaderos: (
    filtro: { page?: number; limit?: number } | number = 1,
    limit?: number,
  ) => {
    const params = new URLSearchParams();
    if (typeof filtro === 'number') {
      params.append('page', String(filtro));
      if (limit) params.append('limit', String(limit));
    } else {
      if (filtro.page) params.append('page', String(filtro.page));
      if (filtro.limit) params.append('limit', String(filtro.limit));
    }
    const qs = params.toString();
    return apiFetch<PaginaDto<LavaderoListado>>(`/admin/lavaderos${qs ? `?${qs}` : ''}`);
  },

  // HU30: PQRS
  getPqrs: (filtro: FiltroPqrs = {}) => {
    const params = new URLSearchParams();
    if (filtro.estado) params.append('estado', filtro.estado);
    if (filtro.tipo) params.append('tipo', filtro.tipo);
    if (filtro.buscar) params.append('buscar', filtro.buscar);
    if (filtro.page) params.append('page', String(filtro.page));
    if (filtro.limit) params.append('limit', String(filtro.limit));
    const qs = params.toString();
    return apiFetch<{ items: PqrsDetalleAdmin[]; total: number }>(`/admin/pqrs${qs ? `?${qs}` : ''}`);
  },

  getPqrsDetalle: (id: string) =>
    apiFetch<PqrsDetalleAdmin>(`/admin/pqrs/${id}`),

  actualizarPqrs: (id: string, dto: { estado?: EstadoPqrs; respuesta_admin?: string }) =>
    apiFetch<PqrsDetalleAdmin>(`/admin/pqrs/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(dto),
    }),

  crearLavadero: (datos: CrearLavaderoAdminInput) =>
    apiFetch<LavaderoListado>('/admin/lavaderos', {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  actualizarLavadero: (id: string, datos: ActualizarLavaderoAdminInput) =>
    apiFetch<LavaderoListado>(`/admin/lavaderos/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(datos),
    }),

  getTiposLavado: (lavaderoId: string) =>
    apiFetch<TipoLavadoAdmin[]>(`/admin/lavaderos/${lavaderoId}/tipos-lavado`),

  crearTipoLavado: (lavaderoId: string, datos: CrearTipoLavadoAdminInput) =>
    apiFetch<TipoLavadoAdmin>(`/admin/lavaderos/${lavaderoId}/tipos-lavado`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  actualizarTipoLavado: (lavaderoId: string, tipoId: string, datos: ActualizarTipoLavadoAdminInput) =>
    apiFetch<TipoLavadoAdmin>(`/admin/lavaderos/${lavaderoId}/tipos-lavado/${tipoId}`, {
      method: 'PATCH',
      body: JSON.stringify(datos),
    }),

  eliminarTipoLavado: (lavaderoId: string, tipoId: string) =>
    apiFetch<{ ok: boolean }>(`/admin/lavaderos/${lavaderoId}/tipos-lavado/${tipoId}`, {
      method: 'DELETE',
    }),

  getDatosBancariosLavadero: (lavaderoId: string) =>
    apiFetch<DatosBancariosLavaderoAdmin | null>(`/admin/lavaderos/${lavaderoId}/datos-bancarios`),

  guardarDatosBancariosLavadero: (lavaderoId: string, datos: GuardarDatosBancariosLavaderoInput) =>
    apiFetch<DatosBancariosLavaderoAdmin>(`/admin/lavaderos/${lavaderoId}/datos-bancarios`, {
      method: 'POST',
      body: JSON.stringify(datos),
    }),

  // HU42 / HU41: Gestión de solicitudes de devolución de dinero
  getDevoluciones: (filtro?: { estado?: string; busqueda?: string }) => {
    const params = new URLSearchParams();
    if (filtro?.estado) params.append('estado', filtro.estado);
    if (filtro?.busqueda) params.append('busqueda', filtro.busqueda);
    const qs = params.toString();
    return apiFetch<DevolucionAdminDto[]>(`/admin/devoluciones${qs ? `?${qs}` : ''}`);
  },

  getDevolucionDetalle: (id: string) =>
    apiFetch<DevolucionAdminDto>(`/admin/devoluciones/${encodeURIComponent(id)}`),

  gestionarDevolucion: (id: string, dto: GestionarDevolucionDto) =>
    apiFetch<DevolucionAdminDto>(`/admin/devoluciones/${encodeURIComponent(id)}/gestionar`, {
      method: 'PATCH',
      body: JSON.stringify(dto),
    }),

  // --- HU41: Cuentas Bancarias, Nómina Conductores y Liquidación Lavaderos ---
  getCuentasBancarias: (filtro?: { estado?: string; rol?: string; busqueda?: string }) => {
    const params = new URLSearchParams();
    if (filtro?.estado) params.append('estado', filtro.estado);
    if (filtro?.rol) params.append('rol', filtro.rol);
    if (filtro?.busqueda) params.append('busqueda', filtro.busqueda);
    const qs = params.toString();
    return apiFetch<CuentaBancariaAdminDto[]>(`/admin/cuentas-bancarias${qs ? `?${qs}` : ''}`);
  },

  getCertificadoBancarioUrl: (id: string) =>
    apiFetch<{ url: string }>(`/admin/cuentas-bancarias/${encodeURIComponent(id)}/certificado-url`),

  aprobarCuentaBancaria: (id: string) =>
    apiFetch<CuentaBancariaAdminDto>(`/admin/cuentas-bancarias/${encodeURIComponent(id)}/aprobar`, {
      method: 'PATCH',
    }),

  rechazarCuentaBancaria: (id: string, motivo: string) =>
    apiFetch<CuentaBancariaAdminDto>(`/admin/cuentas-bancarias/${encodeURIComponent(id)}/rechazar`, {
      method: 'PATCH',
      body: JSON.stringify({ motivo }),
    }),

  getNominaConductores: (periodo?: string) => {
    const qs = periodo ? `?periodo=${encodeURIComponent(periodo)}` : '';
    return apiFetch<ResumenNominaConductoresDto>(`/admin/nomina/conductores${qs}`);
  },

  dispersarNominaConductor: (dto: { periodo: string; referencia: string }) =>
    apiFetch<{ procesados: number; periodo: string; referencia: string; fechaPago: string }>(
      '/admin/nomina/conductores/dispersar',
      {
        method: 'POST',
        body: JSON.stringify(dto),
      },
    ),

  getLiquidacionLavaderos: (filtro?: { desde?: string; hasta?: string }) => {
    const params = new URLSearchParams();
    if (filtro?.desde) params.append('desde', filtro.desde);
    if (filtro?.hasta) params.append('hasta', filtro.hasta);
    const qs = params.toString();
    return apiFetch<ResumenLiquidacionLavaderosDto>(`/admin/nomina/lavaderos${qs ? `?${qs}` : ''}`);
  },

  dispersarLiquidacionLavadero: (dto: { lavaderoId: string; referencia: string; periodoNomina?: string }) =>
    apiFetch<{ lavaderoId: string; serviciosLiquidados: number; referencia: string; fechaPago: string }>(
      '/admin/nomina/lavaderos/dispersar',
      {
        method: 'POST',
        body: JSON.stringify(dto),
      },
    ),
};

export const MAX_PAGINAS_EXPORTACION = 50;

/**
 * Consulta de forma paginada y acumulativa todas las páginas de un recurso en el servidor,
 * garantizando la exportación completa de los registros coincidentes sin omitir datos.
 * Incluye una cota de seguridad (MAX_PAGINAS_EXPORTACION) para prevenir bucles excesivos.
 */
export async function obtenerTodosLosRegistros<T>(
  fetcher: (page: number, limit: number) => Promise<{ items: T[]; total: number }>,
  batchSize = 100,
  maxPaginas = MAX_PAGINAS_EXPORTACION,
): Promise<T[]> {
  const primera = await fetcher(1, batchSize);
  const items = [...(primera?.items ?? [])];
  const total = primera?.total ?? 0;
  let page = 2;
  while (items.length < total && page <= maxPaginas) {
    const siguiente = await fetcher(page, batchSize);
    if (!siguiente?.items || siguiente.items.length === 0) break;
    items.push(...siguiente.items);
    page++;
  }
  return items;
}

