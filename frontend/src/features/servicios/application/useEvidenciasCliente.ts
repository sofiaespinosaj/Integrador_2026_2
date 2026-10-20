import { useCallback, useEffect, useRef, useState } from 'react';
import { mensajeDeError } from '@/core/api/client';
import {
  consultarEvidenciasCliente,
  type EvidenciaLavadoCliente,
} from '../infrastructure/evidencias.api';

export const ESTADOS_CON_EVIDENCIAS: readonly string[] = [
  'lavado_en_proceso',
  'lavado_terminado',
  'en_camino_regreso',
  'vehiculo_entregado',
  'servicio_finalizado',
];

export function tieneEvidenciasVisibles(estado?: string | null): boolean {
  if (!estado) return false;
  return ESTADOS_CON_EVIDENCIAS.includes(estado);
}

export interface UseEvidenciasClienteResultado {
  evidencias: EvidenciaLavadoCliente[];
  cargando: boolean;
  error: string | null;
  totalFotos: number;
  totalVideos: number;
  recargar: () => Promise<void>;
}

// HU17 — Hook para cargar y mantener al día las evidencias de lavado del cliente.
// Se reactiva cuando el servicio entra a lavado_en_proceso o estados posteriores.
export function useEvidenciasCliente(
  servicioId: string | null | undefined,
  estadoServicio?: string | null,
): UseEvidenciasClienteResultado {
  const [evidencias, setEvidencias] = useState<EvidenciaLavadoCliente[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const montado = useRef(true);

  const deberiaConsultar = Boolean(servicioId && tieneEvidenciasVisibles(estadoServicio));

  const recargar = useCallback(async () => {
    if (!servicioId || !deberiaConsultar) return;
    setCargando(true);
    setError(null);
    try {
      const datos = await consultarEvidenciasCliente(servicioId);
      if (montado.current) {
        setEvidencias(datos);
      }
    } catch (err) {
      if (montado.current) {
        setError(mensajeDeError(err));
      }
    } finally {
      if (montado.current) {
        setCargando(false);
      }
    }
  }, [servicioId, deberiaConsultar]);

  useEffect(() => {
    montado.current = true;
    if (deberiaConsultar) {
      const timer = setTimeout(() => {
        void recargar();
      }, 0);
      return () => {
        clearTimeout(timer);
        montado.current = false;
      };
    }

    queueMicrotask(() => {
      if (montado.current) {
        setEvidencias((prev) => (prev.length === 0 ? prev : []));
        setError((prev) => (prev === null ? prev : null));
        setCargando((prev) => (!prev ? prev : false));
      }
    });
    return () => {
      montado.current = false;
    };
  }, [deberiaConsultar, recargar]);

  const totalFotos = evidencias.filter((e) => e.tipo === 'foto').length;
  const totalVideos = evidencias.filter((e) => e.tipo === 'video').length;

  return {
    evidencias,
    cargando,
    error,
    totalFotos,
    totalVideos,
    recargar,
  };
}
