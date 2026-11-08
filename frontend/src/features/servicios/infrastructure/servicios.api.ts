import { api } from '@/core/api/client';
import { esCotizacion, loVisto, type CotizacionCancelacion, type ResultadoCancelacion } from '../domain/cancelacion';
import type { CambiosServicioReq, FiltroServicios, ServicioDetalle } from '../domain/detalle';
import type { CotizacionDevolucion, RadicarDevolucionDto, SolicitudDevolucionRespuesta } from '../domain/devolucion';
import type { CrearServicioReq, ReglasSolicitud, ServicioCreado } from '../domain/solicitud';
import type { TipoLavado, VehiculoSeleccionable } from '../domain/tipos';

export const getCatalogo = async (): Promise<TipoLavado[]> => {
  const response = await api.get<TipoLavado[]>('/servicios/catalogo');
  return response.data;
};

export const getVehiculosSeleccionables = async (): Promise<VehiculoSeleccionable[]> => {
  const response = await api.get<VehiculoSeleccionable[]>('/servicios/vehiculos');
  return response.data;
};

// Reglas de horario y plazo con la hora del servidor (HU06).
export const getReglas = async (): Promise<ReglasSolicitud> => {
  const response = await api.get<ReglasSolicitud>('/servicios/reglas');
  return response.data;
};

// Crea el servicio. 201 al crearlo, 200 si es el reintento de una solicitud ya creada (mismo id).
// Se arma el cuerpo campo por campo: es todo lo que viaja, nunca precio, estado, cliente ni dirección de entrega.
export const crearServicio = async (req: CrearServicioReq): Promise<ServicioCreado> => {
  const cuerpo: CrearServicioReq = {
    id: req.id,
    tipoLavadoId: req.tipoLavadoId,
    vehiculoId: req.vehiculoId,
    direccion: req.direccion,
    latitud: req.latitud,
    longitud: req.longitud,
    fechaHoraRecogida: req.fechaHoraRecogida,
    ...(req.indicacionesAcceso !== undefined ? { indicacionesAcceso: req.indicacionesAcceso } : {}),
    ...(req.notas !== undefined ? { notas: req.notas } : {}),
    ...(req.lavaderoId !== undefined ? { lavaderoId: req.lavaderoId } : {}),
  };
  const response = await api.post<ServicioCreado>('/servicios', cuerpo);
  return response.data;
};

// Mis servicios (HU06, ampliación). Cada servicio trae `acciones`, calculadas por el backend con su reloj.
export const listarServicios = async (filtro: FiltroServicios): Promise<ServicioDetalle[]> => {
  const response = await api.get<ServicioDetalle[]>('/servicios', { params: { estado: filtro } });
  return response.data;
};

export const getServicio = async (id: string): Promise<ServicioDetalle> => {
  const response = await api.get<ServicioDetalle>(`/servicios/${encodeURIComponent(id)}`);
  return response.data;
};

// Edita dirección (con sus coordenadas), fecha y hora o indicaciones. Se arma el cuerpo campo por campo y solo
// con lo que viene: nunca precio, estado, vehículo ni tipo de lavado, aunque se los cuelen.
export const actualizarServicio = async (id: string, cambios: CambiosServicioReq): Promise<ServicioDetalle> => {
  const cuerpo: CambiosServicioReq = {
    ...(cambios.direccion !== undefined ? { direccion: cambios.direccion } : {}),
    ...(cambios.latitud !== undefined ? { latitud: cambios.latitud } : {}),
    ...(cambios.longitud !== undefined ? { longitud: cambios.longitud } : {}),
    ...(cambios.fechaHoraRecogida !== undefined ? { fechaHoraRecogida: cambios.fechaHoraRecogida } : {}),
    ...(cambios.indicacionesAcceso !== undefined ? { indicacionesAcceso: cambios.indicacionesAcceso } : {}),
  };
  const response = await api.patch<ServicioDetalle>(`/servicios/${encodeURIComponent(id)}`, cuerpo);
  return response.data;
};

// Respuesta de POST /servicios/:id/cancelar: el detalle más lo que se cobró (ausente en un backend anterior).
export type ServicioCancelado = ServicioDetalle & { cancelacion?: ResultadoCancelacion };

// Cuánto falta y cuánto costaría cancelar ahora (HU29). Solo lectura; el backend la calcula con SU reloj.
export const cotizarCancelacion = async (id: string): Promise<CotizacionCancelacion> => {
  const response = await api.get<unknown>(`/servicios/${encodeURIComponent(id)}/cancelacion`);
  if (!esCotizacion(response.data)) throw new Error('Cotización de cancelación no válida');
  return response.data;
};

// Cancela el servicio. Con `visto` (la cotización que la persona vio) envía SOLO { cotizacion: { aplicaCobro, monto } }; sin él
// no envía cuerpo y el backend cancela únicamente si no hay cobro. 200 también si ya estaba cancelado (reintento seguro).
// 409 con `code`: CANCELACION_CAMBIO (trae la cotización nueva) o SERVICIO_YA_AVANZO.
export const cancelarServicio = async (id: string, visto?: CotizacionCancelacion): Promise<ServicioCancelado> => {
  const url = `/servicios/${encodeURIComponent(id)}/cancelar`;
  const response = visto ? await api.post<ServicioCancelado>(url, { cotizacion: loVisto(visto) }) : await api.post<ServicioCancelado>(url);
  return response.data;
};

// HU12: Datos espaciales y de seguimiento del conductor en tiempo real para el cliente.
export interface ServicioTrackingResponse {
  servicioId: string;
  estado: string;
  recogida: {
    direccion: string;
    latitud: number;
    longitud: number;
  };
  entrega: {
    direccion: string;
    latitud: number;
    longitud: number;
  };
  indicacionesAcceso: string | null;
  lavadero: {
    id: string;
    nombre: string;
    direccion: string | null;
    latitud: number | null;
    longitud: number | null;
  } | null;
  conductor: {
    id: string;
    nombre: string;
    apellido: string;
    telefono: string | null;
    vehiculo: {
      placa: string;
      marca: string;
      linea: string;
    } | null;
  } | null;
  ultimaUbicacionConductor: {
    latitud: number;
    longitud: number;
    fechaHora: string;
  } | null;
}

export const getTrackingServicio = async (id: string): Promise<ServicioTrackingResponse> => {
  const response = await api.get<ServicioTrackingResponse>(`/servicios/${encodeURIComponent(id)}/tracking`);
  return response.data;
};

// HU42: Devolución por cancelación de servicio pagado.

/** Cotiza el desglose del reembolso y trae datos precargados del perfil del cliente. */
export const cotizarDevolucion = async (id: string): Promise<CotizacionDevolucion> => {
  const response = await api.get<CotizacionDevolucion>(`/servicios/${encodeURIComponent(id)}/cotizar-devolucion`);
  return response.data;
};

/** Radica la solicitud de devolución (con datos bancarios del cliente). */
export const radicarDevolucion = async (id: string, dto: RadicarDevolucionDto): Promise<SolicitudDevolucionRespuesta> => {
  const response = await api.post<SolicitudDevolucionRespuesta>(`/servicios/${encodeURIComponent(id)}/radicar-devolucion`, dto);
  return response.data;
};

/** Consulta la solicitud de devolución ya radicada para un servicio. null si no existe. */
export const consultarDevolucion = async (id: string): Promise<SolicitudDevolucionRespuesta | null> => {
  try {
    const response = await api.get<SolicitudDevolucionRespuesta>(`/servicios/${encodeURIComponent(id)}/devolucion`);
    return response.data;
  } catch {
    return null;
  }
};

/** Lista todas las solicitudes de devolución del cliente autenticado. */
export const getMisDevoluciones = async (): Promise<SolicitudDevolucionRespuesta[]> => {
  try {
    const response = await api.get<SolicitudDevolucionRespuesta[]>('/servicios/mis-devoluciones');
    return response.data ?? [];
  } catch {
    return [];
  }
};

