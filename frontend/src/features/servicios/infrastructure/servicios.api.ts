import { api } from '@/core/api/client';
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
  };
  const response = await api.post<ServicioCreado>('/servicios', cuerpo);
  return response.data;
};
