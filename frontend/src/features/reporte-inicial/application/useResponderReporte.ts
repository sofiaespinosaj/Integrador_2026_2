import { useCallback, useRef, useState } from 'react';
import { ErrorReporteApp, MENSAJE_GENERICO } from '../domain/errores';
import { construirEntradaRespuesta, validarRespuestaCliente, type BorradorRespuesta } from '../domain/respuesta';
import type { ResultadoRespuesta } from '../domain/tipos';
import { reporteApi } from '../infrastructure/reporteApi';

// HU15 · T38 · RH15-28…32 — Responder el reporte como CLIENTE. Valida antes de mandar (no aceptar sin detalle: el mensaje sale del dominio), se protege del doble
// toque con una referencia (responde en el mismo instante; el estado tarda un ciclo) y ante un error muestra el mensaje en español. Responder es idempotente
// en el servidor: repetir la misma respuesta no cuenta otra ronda.
export interface Respondiendo {
  enviando: boolean;
  error: string | null;
  limpiarError: () => void;
  // Devuelve el resultado, o null si no se pudo (el motivo queda en `error`).
  responder: (aceptar: boolean, borrador: BorradorRespuesta) => Promise<ResultadoRespuesta | null>;
}

export function useResponderReporte(servicioId: string): Respondiendo {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enCurso = useRef(false);

  const responder = useCallback(
    async (aceptar: boolean, borrador: BorradorRespuesta): Promise<ResultadoRespuesta | null> => {
      if (enCurso.current) return null;
      const validacion = validarRespuestaCliente(aceptar, borrador);
      if (!validacion.valido) {
        setError(validacion.error);
        return null;
      }
      enCurso.current = true;
      setEnviando(true);
      setError(null);
      try {
        return await reporteApi.responder(servicioId, construirEntradaRespuesta(aceptar, borrador));
      } catch (e) {
        setError(e instanceof ErrorReporteApp ? e.message : MENSAJE_GENERICO);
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
