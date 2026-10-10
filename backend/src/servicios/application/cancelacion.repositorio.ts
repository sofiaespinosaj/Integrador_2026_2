import type { CotizacionCancelacion, LoVisto, ResultadoCancelacion } from '../domain/cancelacion.js';

// Puerto (HU29) sobre las funciones de la base `cotizar_cancelacion_servicio` y `cancelar_servicio_cliente`. La regla
// (estados, umbral, conductor, tarifa) vive en la base: aquí no se recalcula nada. Un servicio ajeno o inexistente es
// `NotFoundException`; uno que ya no es cancelable, `ConflictException` con el código `SERVICIO_YA_AVANZO`.
export abstract class CancelacionRepositorio {
  abstract cotizar(userId: string, servicioId: string): Promise<CotizacionCancelacion>;
  // `visto` = lo que el cliente vio al confirmar; `null` = no envió cotización (compatibilidad con la app anterior).
  abstract cancelar(userId: string, servicioId: string, visto: LoVisto | null): Promise<ResultadoCancelacion>;
}
