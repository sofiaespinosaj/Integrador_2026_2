// HU12 / HU09 / HU22 — Cliente API para transiciones y confirmación de entrega del servicio por el conductor.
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
    const { data } = await api.post<{ resultado?: 'cambiado' | 'idempotente'; estado?: string }>(
      `/servicios/${servicioId}/transicion`,
      {
        estadoEsperado,
        estadoDestino,
        motivo: motivo ?? null,
      },
    );
    return {
      ok: true,
      resultado: data.resultado,
      estado: data.estado,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      mensajeError: mensajeDeError(err),
    };
  }
}

export interface RespuestaConfirmarEntrega {
  ok: boolean;
  finalizado?: boolean;
  estado?: string;
  mensajeError?: string;
}

// HU22: Confirma entrega conforme con GPS, transiciona a servicio_finalizado y acredita saldo para nómina
export async function confirmarEntregaConforme(
  servicioId: string,
  coordenadas: { latitud: number; longitud: number },
): Promise<RespuestaConfirmarEntrega> {
  try {
    const { data } = await api.post<{ finalizado: boolean; estado: string }>(
      `/servicios/${servicioId}/confirmar-entrega`,
      coordenadas,
    );
    return {
      ok: true,
      finalizado: data.finalizado,
      estado: data.estado,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      mensajeError: mensajeDeError(err),
    };
  }
}

export interface ItemLiquidacionConductor {
  id: string;
  servicioId: string;
  montoTotal: number;
  porcentajeConductor: number;
  montoNetoConductor: number;
  estadoPagoConductor: 'pendiente' | 'liquidado';
  createdAt: string;
  liquidadoAt?: string | null;
}

export interface ResumenGananciasConductor {
  saldoPendiente: number;
  saldoLiquidado: number;
  totalGanado: number;
  serviciosCompletados: number;
  liquidaciones: ItemLiquidacionConductor[];
}

// HU22: Consulta liquidaciones acumuladas del conductor (pendientes y liquidadas)
export async function consultarMisGananciasConductor(): Promise<ResumenGananciasConductor> {
  const { data } = await api.get<ResumenGananciasConductor>('/servicios/conductor/mis-ganancias');
  return data;
}
