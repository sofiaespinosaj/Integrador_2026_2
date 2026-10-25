import { useCallback, useRef, useState } from 'react';
import { ErrorComparativoApp, MENSAJE_GENERICO } from '../domain/errores';
import { construirEntradaRespuesta, validarRespuesta, type BorradorComparativo, type DecisionCliente } from '../domain/respuestaCliente';
import type { ResultadoRespuestaApp } from '../domain/tipos';
import { comparativoApi } from '../infrastructure/comparativoApi';

// HU19 · T57 · RH19-45 a RH19-47 — Responder el reporte comparativo como CLIENTE. Valida antes de mandar (no estar de acuerdo sin comentario: el mensaje sale del dominio), se
// protege del doble toque con una referencia (responde en el mismo instante; el estado tarda un ciclo) y ante un error muestra el mensaje en español (incluidos «ya
// respondiste» y el 429). Responder es idempotente en el servidor: repetir la misma respuesta no cambia nada.
export interface Respondiendo {
  enviando: boolean;
  error: string | null;
  limpiarError: () => void;
  // Devuelve el resultado, o null si no se pudo (el motivo queda en `error`).
  responder: (decision: DecisionCliente, borrador: BorradorComparativo) => Promise<ResultadoRespuestaApp | null>;
}

export function useResponderComparativo(servicioId: string): Respondiendo {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enCurso = useRef(false);

  const responder = useCallback(
    async (decision: DecisionCliente, borrador: BorradorComparativo): Promise<ResultadoRespuestaApp | null> => {
      if (enCurso.current) return null;
      const validacion = validarRespuesta(decision, borrador);
      if (!validacion.valido) {
        setError(validacion.error);
        return null;
      }
      enCurso.current = true;
      setEnviando(true);
      setError(null);
      try {
        return await comparativoApi.responder(servicioId, construirEntradaRespuesta(decision, borrador));
      } catch (e) {
        setError(e instanceof ErrorComparativoApp ? e.message : MENSAJE_GENERICO);
        return null;
      } finally {
        enCurso.current = false;
        setEnviando(false);
      }
    },
    [servicioId],
  );

  return { enviando, error, limpiarError: useCallback(() => setError(null), []), responder };
}
