import { apiFetch } from '../lib/apiClient';
import { supabase } from '../lib/supabase';
import type {
  AlertaDto,
  ClienteListado,
  ConductorListado,
  HistorialChatAdminRespuesta,
  LavaderoListado,
  MetricasDashboardDto,
  PaginaDto,
  ServicioDetalleAdmin,
  ServicioListado,
  TelemetriaServicioDto,
  TipoAlerta,
  TrazabilidadAdminRespuesta,
  VehiculoListado,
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
  getServicios: (filtro: { estado?: string; desde?: string; hasta?: string; page?: number; limit?: number } = {}) => {
    const params = new URLSearchParams();
    if (filtro.estado) params.append('estado', filtro.estado);
    if (filtro.desde) params.append('desde', filtro.desde);
    if (filtro.hasta) params.append('hasta', filtro.hasta);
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
  getConductores: (filtro: { estado?: string; page?: number; limit?: number } = {}) => {
    const params = new URLSearchParams();
    if (filtro.estado) params.append('estado', filtro.estado);
    if (filtro.page) params.append('page', String(filtro.page));
    if (filtro.limit) params.append('limit', String(filtro.limit));
    const qs = params.toString();
    return apiFetch<PaginaDto<ConductorListado>>(`/admin/conductores${qs ? `?${qs}` : ''}`);
  },

  getConductorDetalle: (id: string) =>
    apiFetch<ConductorListado>(`/admin/conductores/${id}`),

  actualizarEstadoConductor: async (id: string, nuevoEstado: 'verificado' | 'aprobado' | 'pendiente') => {
    try {
      return await apiFetch(`/admin/conductores/${id}/estado`, {
        method: 'PATCH',
        body: JSON.stringify({ estado: nuevoEstado }),
      });
    } catch {
      const { data, error } = await supabase
        .from('conductores')
        .update({
          estado_verificacion: nuevoEstado,
          estado_disponibilidad: nuevoEstado === 'verificado' || nuevoEstado === 'aprobado' ? 'disponible' : 'bloqueado',
        })
        .eq('id', id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data;
    }
  },

  // Clientes
  getClientes: (page = 1, limit = 20) =>
    apiFetch<PaginaDto<ClienteListado>>(`/admin/clientes?page=${page}&limit=${limit}`),

  actualizarEstadoCliente: async (id: string, verificado: boolean) => {
    try {
      return await apiFetch(`/admin/clientes/${id}/estado`, {
        method: 'PATCH',
        body: JSON.stringify({ verificado }),
      });
    } catch {
      const { data, error } = await supabase
        .from('clientes')
        .update({ rostro_verificado: verificado })
        .eq('id', id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data;
    }
  },

  // Vehículos
  getVehiculos: (page = 1, limit = 20) =>
    apiFetch<PaginaDto<VehiculoListado>>(`/admin/vehiculos?page=${page}&limit=${limit}`),

  // Lavaderos
  getLavaderos: (page = 1, limit = 20) =>
    apiFetch<PaginaDto<LavaderoListado>>(`/admin/lavaderos?page=${page}&limit=${limit}`),
};
