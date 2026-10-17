import { ErrorInspeccionApp } from '../domain/errores';
import { puedeReintentarSubida } from '../domain/inspeccion';

// HU13 · T43 — Reintento de la subida de UNA toma (RF-30, RF-46): hasta 3 intentos con espera creciente (1 s y 3 s), SOLO ante red
// caída, tiempo agotado y errores del servidor (5xx), y SIEMPRE con la misma claveToma: el backend devuelve la toma ya guardada en
// vez de duplicarla. Los 4xx ya dicen qué pasó y no se reintentan a ciegas (incluido el 429, que pide esperar).

export const MAX_INTENTOS_SUBIDA = 3;
export const ESPERAS_REINTENTO_MS = [1000, 3000] as const;

export interface OpcionesReintento<T> {
  // Una subida con la clave indicada (la misma en cada intento).
  subir: (claveToma: string) => Promise<T>;
  claveToma: string;
  esperar?: (ms: number) => Promise<void>;
  // Se llama antes de esperar para un nuevo intento: `intentoFallido` es 1, 2…
  alReintentar?: (intentoFallido: number, error: ErrorInspeccionApp) => void;
  // true si la pantalla ya no existe: no se reintenta más.
  cancelado?: () => boolean;
}

const dormir = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

export async function subirConReintento<T>(opciones: OpcionesReintento<T>): Promise<T> {
  const { subir, claveToma, esperar = dormir, alReintentar, cancelado } = opciones;
  for (let intento = 1; ; intento += 1) {
    try {
      return await subir(claveToma);
    } catch (error) {
      const reintentable =
        error instanceof ErrorInspeccionApp &&
        puedeReintentarSubida({ status: error.status, hayRespuesta: error.hayRespuesta }) &&
        intento < MAX_INTENTOS_SUBIDA;
      if (!reintentable) throw error;
      alReintentar?.(intento, error as ErrorInspeccionApp);
      await esperar(ESPERAS_REINTENTO_MS[intento - 1] ?? ESPERAS_REINTENTO_MS[ESPERAS_REINTENTO_MS.length - 1]);
      if (cancelado?.()) throw new Error('Subida cancelada');
    }
  }
}
