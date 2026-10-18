import { useCallback, useRef, useState } from 'react';
import { ErrorReporteApp, MENSAJE_GENERICO } from '../domain/errores';
import { reporteApi } from '../infrastructure/reporteApi';

// HU15 · T41 · RH15-47, RH15-48 — «Llevar al lavadero»: la transición de la HU09 inspeccion_inicial → en_camino_lavadero, que el servidor solo permite con el reporte
// ACEPTADO (backend y base). La tarjeta solo habilita el botón con el reporte aceptado, pero el servidor es la autoridad: si responde 409 (por ejemplo, el reporte cambió),
// el mensaje en español se muestra tal cual. Se protege del doble toque con una referencia. `alTerminar` recarga el servicio activo.
export interface LlevandoAlLavadero {
  enviando: boolean;
  error: string | null;
  limpiarError: () => void;
  llevar: () => Promise<void>;
}

export function useLlevarAlLavadero(servicioId: string | null, alTerminar: () => void | Promise<void>): LlevandoAlLavadero {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enCurso = useRef(false);

  const llevar = useCallback(async () => {
    if (enCurso.current) return;
    if (!servicioId) return;
    enCurso.current = true;
    setEnviando(true);
    setError(null);
    try {
      await reporteApi.llevarAlLavadero(servicioId);
    } catch (e) {
      setError(e instanceof ErrorReporteApp ? e.message : MENSAJE_GENERICO);
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
    // Tanto si salió bien como si no, se relee el servicio: la pantalla muestra la verdad.
    await alTerminar();
  }, [servicioId, alTerminar]);

  return { enviando, error, limpiarError: useCallback(() => setError(null), []), llevar };
}
