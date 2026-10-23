import { ErrorInspeccionApp } from '../domain/errores';
import type { EventoInspeccionFinal } from '../domain/estadoFinal';
import { avanceFinalDeVista, type AvanceFinal, type ComprobacionFinal } from '../domain/inspeccionFinal';
import type { VistaInspeccionFinal } from '../domain/tiposFinal';

// HU18 · T29 — Lógica de los hooks de la inspección final, sin React para poder probarla.

// Abre (o retoma) la final. Si el servicio ya salió de `en_camino_regreso` solo se LEE, en modo lectura.
export async function cargarInspeccionFinal(
  api: { abrir: (servicioId: string) => Promise<VistaInspeccionFinal>; obtener: (servicioId: string) => Promise<VistaInspeccionFinal> },
  servicioId: string,
): Promise<{ vista: VistaInspeccionFinal; lectura: boolean }> {
  try {
    return { vista: await api.abrir(servicioId), lectura: false };
  } catch (error) {
    if (error instanceof ErrorInspeccionApp && error.code === 'ESTADO_SERVICIO_INVALIDO_FINAL') {
      return { vista: await api.obtener(servicioId), lectura: true };
    }
    throw error;
  }
}

// Una operación que escribe (cerrar, excepciones): avisa el resultado al estado y vuelve a lanzar el mismo error. No reintenta ni encola.
export async function ejecutarOperacion<T>(accion: () => Promise<T>, avisar: (evento: EventoInspeccionFinal) => void): Promise<T> {
  try {
    const resultado = await accion();
    avisar({ tipo: 'operacion_ok' });
    return resultado;
  } catch (error) {
    avisar({ tipo: 'operacion_fallo', codigo: error instanceof ErrorInspeccionApp ? error.code : 'NO_DISPONIBLE' });
    throw error;
  }
}

// Comprobación para el botón de entrega: FALLA CERRADO. Cualquier error o respuesta sin ángulos es «error» y sin avance.
export async function comprobarAvanceFinal(
  api: { obtener: (servicioId: string) => Promise<VistaInspeccionFinal> },
  servicioId: string,
): Promise<{ comprobacion: ComprobacionFinal; avance: AvanceFinal | null }> {
  try {
    const avance = avanceFinalDeVista(await api.obtener(servicioId));
    return avance ? { comprobacion: 'ok', avance } : { comprobacion: 'error', avance: null };
  } catch {
    return { comprobacion: 'error', avance: null };
  }
}

// La URL de la foto inicial dura poco: se pide otra 15 s antes de que expire (mínimo 5 s).
export function msHastaRefrescarGuia(expiraEnSegundos: unknown): number | null {
  if (typeof expiraEnSegundos !== 'number' || !Number.isFinite(expiraEnSegundos) || expiraEnSegundos <= 0) return null;
  return Math.max(5_000, (expiraEnSegundos - 15) * 1000);
}
