import { api } from '@/core/api/client';
import type { AsignarLavaderoRequest, LavaderoSalida } from '../domain/lavadero';

export async function getCatalogoLavaderos(): Promise<LavaderoSalida[]> {
  try {
    const { data } = await api.get<LavaderoSalida[]>('/lavaderos');
    return data;
  } catch (error: any) {
    console.error(
      '[getCatalogoLavaderos] Error al obtener catálogo de lavaderos:',
      error.response?.data ?? error.message ?? error,
    );
    throw error;
  }
}

export async function asignarLavadero(req: AsignarLavaderoRequest): Promise<LavaderoSalida> {
  try {
    const { data } = await api.post<LavaderoSalida>('/lavaderos/asignar', req);
    return data;
  } catch (error: any) {
    console.error(
      '[asignarLavadero] Error al asignar lavadero:',
      error.response?.data ?? error.message ?? error,
    );
    throw error;
  }
}
