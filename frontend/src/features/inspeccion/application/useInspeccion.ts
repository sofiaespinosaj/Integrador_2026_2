import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorInspeccionApp } from '../domain/errores';
import type { VistaInspeccion } from '../domain/tipos';
import { inspeccionApi } from '../infrastructure/inspeccionApi';

// HU13 · T43 — Carga la inspección de un servicio: la abre o la retoma (idempotente) y deja el avance guardado en la base, de modo
// que reabrir la pantalla tras abandonar muestra lo ya hecho sin duplicar tomas (RF-32). Si el servicio ya no está en inspección
// inicial, abrir da 409: entonces solo se LEE el avance (modo consulta).
export type EstadoCarga = 'cargando' | 'lista' | 'error';

export interface InspeccionCargada {
  estado: EstadoCarga;
  vista: VistaInspeccion | null;
  // Mensaje en español cuando estado = 'error'.
  error: string | null;
  // true si solo se puede consultar (el servicio ya no está en inspección inicial o la inspección está cerrada).
  soloLectura: boolean;
  recargar: () => Promise<void>;
  // Reemplaza la vista sin ir a la red (por ejemplo, tras cerrar).
  actualizarVista: (vista: VistaInspeccion) => void;
}

const MENSAJE_CARGA = 'No pudimos cargar la inspección. Intenta de nuevo.';

export function useInspeccion(servicioId: string): InspeccionCargada {
  const [estado, setEstado] = useState<EstadoCarga>('cargando');
  const [vista, setVista] = useState<VistaInspeccion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [soloLectura, setSoloLectura] = useState(false);
  const montado = useRef(true);

  // Abre o retoma; si el servicio ya no está en inspección inicial (409) solo lee el avance.
  const traer = useCallback(async (): Promise<{ v: VistaInspeccion; lectura: boolean }> => {
    try {
      return { v: await inspeccionApi.abrir(servicioId), lectura: false };
    } catch (e) {
      if (e instanceof ErrorInspeccionApp && e.code === 'ESTADO_SERVICIO_INVALIDO') {
        return { v: await inspeccionApi.obtener(servicioId), lectura: true };
      }
      throw e;
    }
  }, [servicioId]);

  const mostrar = useCallback((v: VistaInspeccion, lectura: boolean) => {
    setVista(v);
    setSoloLectura(lectura || v.cerrada);
    setError(null);
    setEstado('lista');
  }, []);

  const fallar = useCallback((e: unknown) => {
    setError(e instanceof ErrorInspeccionApp ? e.message : MENSAJE_CARGA);
    setEstado('error');
  }, []);

  // Carga inicial: el estado ya parte en «cargando», así que aquí solo se escribe estado al RESPONDER.
  useEffect(() => {
    montado.current = true;
    traer()
      .then(({ v, lectura }) => montado.current && mostrar(v, lectura))
      .catch((e: unknown) => montado.current && fallar(e));
    return () => {
      montado.current = false;
    };
  }, [traer, mostrar, fallar]);

  const recargar = useCallback(async () => {
    setEstado('cargando');
    try {
      const { v, lectura } = await traer();
      if (montado.current) mostrar(v, lectura);
    } catch (e) {
      if (montado.current) fallar(e);
    }
  }, [traer, mostrar, fallar]);

  const actualizarVista = useCallback((nueva: VistaInspeccion) => {
    setVista(nueva);
    setSoloLectura(nueva.cerrada);
  }, []);

  return { estado, vista, error, soloLectura, recargar, actualizarVista };
}
