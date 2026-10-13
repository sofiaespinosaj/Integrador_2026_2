// HU08 – Cliente API para aceptación y rechazo de ofertas de asignación de conductores.
import { api, mensajeDeError } from '@/core/api/client';

export interface RespuestaAceptacion {
  ok: boolean;
  resultado?: string;
  estado?: string;
  servicioId?: string;
  conductorId?: string;
  mensajeError?: string;
}

export const asignacionApi = {
  /**
   * Intenta adjudicarse el servicio (First-Come, First-Served).
   * Si otro conductor ganó, la API devuelve 409 Conflict.
   */
  async aceptar(servicioId: string): Promise<RespuestaAceptacion> {
    try {
      const { data } = await api.post<RespuestaAceptacion>(`/asignaciones/${servicioId}/aceptar`);
      return { ...data };
    } catch (err: unknown) {
      return {
        ok: false,
        mensajeError: mensajeDeError(err),
      };
    }
  },

  /**
   * Declina la oferta del servicio.
   */
  async rechazar(servicioId: string): Promise<{ ok: boolean }> {
    try {
      await api.post(`/asignaciones/${servicioId}/rechazar`);
      return { ok: true };
    } catch {
      // Best-effort
      return { ok: true };
    }
  },
};
