import { api } from '@/core/api/client';
import type { Trazabilidad } from '../domain/tipos';

// Hitos del servicio con la hora del servidor (HU09). Un servicio ajeno y uno inexistente dan el mismo 404.
export const getTrazabilidad = async (id: string): Promise<Trazabilidad> => {
  const response = await api.get<Trazabilidad>(`/servicios/${encodeURIComponent(id)}/trazabilidad`);
  return response.data;
};
