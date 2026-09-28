import { api } from '@/core/api/client';
import type { TipoLavado, Vehiculo, SolicitarServicioReq, SolicitarServicioRes } from '../domain/tipos';

export const getCatalogoTiposLavado = async (): Promise<TipoLavado[]> => {
  const response = await api.get<TipoLavado[]>('/servicios/catalogo');
  return response.data;
};

export const getMisVehiculos = async (): Promise<Vehiculo[]> => {
  const response = await api.get<Vehiculo[]>('/servicios/vehiculos');
  return response.data;
};

export const solicitarServicioLavado = async (req: SolicitarServicioReq): Promise<SolicitarServicioRes> => {
  const response = await api.post<SolicitarServicioRes>('/servicios/solicitar', req);
  return response.data;
};
