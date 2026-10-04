import { api } from '@/core/api/client';
import type { TipoLavado, VehiculoSeleccionable } from '../domain/tipos';

export const getCatalogo = async (): Promise<TipoLavado[]> => {
  const response = await api.get<TipoLavado[]>('/servicios/catalogo');
  return response.data;
};

export const getVehiculosSeleccionables = async (): Promise<VehiculoSeleccionable[]> => {
  const response = await api.get<VehiculoSeleccionable[]>('/servicios/vehiculos');
  return response.data;
};
