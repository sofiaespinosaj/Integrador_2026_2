// HU12 / HU09 — Cliente API para transiciones de estado del servicio ejecutadas por el conductor.
import { api, mensajeDeError } from '@/core/api/client';

export interface RespuestaTransicionConductor {
  ok: boolean;
  resultado?: 'cambiado' | 'idempotente';
  estado?: string;
  mensajeError?: string;
}

export async function transicionarServicioConductor(
  servicioId: string,
  estadoEsperado: string,
  estadoDestino: string,
  motivo?: string | null,
): Promise<RespuestaTransicionConductor> {
  try {
    const { data } = await api.post<RespuestaTransicionConductor>(`/servicios/${servicioId}/transicion`, {
      estadoEsperado,
      estadoDestino,
      motivo: motivo ?? null,
    });
    return { ok: true, ...data };
  } catch (err: unknown) {
    return {
      ok: false,
      mensajeError: mensajeDeError(err),
    };
  }
}
