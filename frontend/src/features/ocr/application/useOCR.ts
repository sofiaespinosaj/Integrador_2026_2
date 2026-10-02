import { useState, useCallback } from 'react';
import { mensajeDeError } from '@/core/api/client';
import type { DatosExtraidos } from '../domain/tipos';
import { procesarCedula } from '../infrastructure/ocrApi';

type EstadoOCR = 'idle' | 'procesando' | 'exito' | 'error';

interface UseOCRResult {
  estado: EstadoOCR;
  datos: DatosExtraidos | null;
  mensajeError: string | null;
  escanear: (uri: string) => Promise<DatosExtraidos | null>;
  reiniciar: () => void;
}

/**
 * Hook que encapsula todo el ciclo de vida del OCR:
 * llamada al backend → parseo del resultado → estados de carga/error/éxito.
 */
export function useOCR(): UseOCRResult {
  const [estado, setEstado] = useState<EstadoOCR>('idle');
  const [datos, setDatos] = useState<DatosExtraidos | null>(null);
  const [mensajeError, setMensajeError] = useState<string | null>(null);

  const escanear = useCallback(async (uri: string): Promise<DatosExtraidos | null> => {
    setEstado('procesando');
    setDatos(null);
    setMensajeError(null);

    try {
      const resultado = await procesarCedula(uri);

      if (resultado.success && resultado.data) {
        setDatos(resultado.data);
        setEstado('exito');
        return resultado.data;
      } else {
        // El servidor respondió OK pero no pudo extraer datos
        const errorMsg = resultado.message || 'No se pudo leer la cédula. Intente de nuevo.';
        setMensajeError(errorMsg);
        setEstado('error');
        return null;
      }
    } catch (e) {
      const errorMsg = mensajeDeError(e);
      setMensajeError(errorMsg);
      setEstado('error');
      return null;
    }
  }, []);

  const reiniciar = useCallback(() => {
    setEstado('idle');
    setDatos(null);
    setMensajeError(null);
  }, []);

  return { estado, datos, mensajeError, escanear, reiniciar };
}
