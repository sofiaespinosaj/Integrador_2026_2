import type { ServicioDetalle } from './servicio.js';

// Cancelación del cliente (HU29). La REGLA (estados, umbral, conductor, tarifa) vive en la base, en la función
// `cancelacion_evaluar`; el backend solo traduce. Aquí están los tipos y los textos del contrato.

// Los mismos tres estados que lista la migración 2 (`cancelacion_evaluar`); una prueba de contrato de fuente los compara.
export const ESTADOS_CANCELABLES = ['solicitado', 'conductor_asignado', 'en_camino_recogida'] as const;

export const CODIGO_CANCELACION_CAMBIO = 'CANCELACION_CAMBIO';
export const CODIGO_SERVICIO_YA_AVANZO = 'SERVICIO_YA_AVANZO';

export const MSG_CANCELACION_CAMBIO = 'El costo de cancelar cambió. Revísalo y confirma de nuevo';
export const MSG_SERVICIO_YA_AVANZO = 'El servicio ya avanzó y no se puede cancelar';
export const MSG_NO_SE_PUDO_CANCELAR = 'No se pudo cancelar el servicio';

// Lo que ve la app antes de confirmar. `monto` es la tarifa vigente o `null` si no está definida (nunca 0).
// Todo lo calcula la base con SU hora; las fechas son instantes UTC en ISO 8601.
export interface CotizacionCancelacion {
  estadoPermiteCancelar: boolean;
  aplicaCobro: boolean;
  monto: number | null;
  // Parte entera de los minutos hasta la recogida, mínimo 0 (solo para mostrar: la decisión usa el intervalo completo).
  minutosRestantes: number;
  horaVencida: boolean;
  limiteSinCobro: string;
  conductorAsignado: boolean;
  ahora: string;
}

// Lo que el cliente VIO al confirmar. Lo cobrado debe ser exactamente esto (bandera y monto, nunca los segundos).
export interface LoVisto {
  aplicaCobro: boolean;
  monto: number | null;
}

// Lo que quedó guardado al cancelar (también en el reintento).
export interface CancelacionGuardada {
  aplicoCobro: boolean;
  monto: number | null;
}

export type ResultadoCancelacion =
  | {
      tipo: 'cancelado' | 'idempotente';
      aplicoCobro: boolean;
      monto: number | null;
      canceladoAt: string;
      // Solo en `cancelado` y si había conductor (para el notificador); nulo en el reintento.
      conductorId: string | null;
    }
  | { tipo: 'cambio_cotizacion'; cotizacion: CotizacionCancelacion };

// Respuesta de POST /servicios/:id/cancelar: el detalle de siempre (lista y detalle NO exponen el cobro) más lo que quedó
// guardado de la cancelación.
export type RespuestaCancelacion = ServicioDetalle & { cancelacion: CancelacionGuardada };
