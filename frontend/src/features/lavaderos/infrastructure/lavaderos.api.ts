import { api } from '@/core/api/client';
import type { AsignarLavaderoRequest, LavaderoSalida, TipoLavadoLavadero } from '../domain/lavadero';
import { LAVADEROS_FALLBACK, TIPOS_LAVADERO_FALLBACK } from '../domain/catalogo';

export { LAVADEROS_FALLBACK, TIPOS_LAVADERO_FALLBACK };

export async function getCatalogoLavaderos(): Promise<LavaderoSalida[]> {
  try {
    const { data } = await api.get<LavaderoSalida[]>('/lavaderos');
    // Si la API devuelve los lavaderos aliados los usamos; si está vacío usamos los aliados de catálogo
    if (Array.isArray(data) && data.length > 0) {
      return data;
    }
    return LAVADEROS_FALLBACK;
  } catch (error: any) {
    console.warn('[getCatalogoLavaderos] Error en API, usando lavaderos aliados de referencia:', error.message);
    return LAVADEROS_FALLBACK;
  }
}

export async function getLavaderoPorId(id: string): Promise<LavaderoSalida> {
  try {
    const { data } = await api.get<LavaderoSalida>(`/lavaderos/${id}`);
    return data;
  } catch (error: any) {
    console.warn(`[getLavaderoPorId] Error obteniendo lavadero ${id}, buscando en catálogo local.`);
    const encontrado = LAVADEROS_FALLBACK.find((l) => l.id === id);
    if (encontrado) return encontrado;
    throw error;
  }
}

export async function getTiposLavadoPorLavadero(lavaderoId: string): Promise<TipoLavadoLavadero[]> {
  try {
    const { data } = await api.get<TipoLavadoLavadero[]>(`/lavaderos/${lavaderoId}/tipos-lavado`);
    if (Array.isArray(data) && data.length > 0) {
      return data;
    }
    return TIPOS_LAVADERO_FALLBACK[lavaderoId] || [];
  } catch (error: any) {
    console.warn(`[getTiposLavadoPorLavadero] Error en API para lavadero ${lavaderoId}, usando paquetes locales.`);
    return TIPOS_LAVADERO_FALLBACK[lavaderoId] || [];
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
