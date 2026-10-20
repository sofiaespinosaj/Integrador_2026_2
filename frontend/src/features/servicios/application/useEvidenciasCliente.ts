import { useCallback, useEffect, useMemo, useState } from 'react';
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

export interface EstadoEvidencias {
  cargando: boolean;
  evidencias: EvidenciaLavadoCliente[];
  error: string | null;
}

export const estadoInicialEvidencias: EstadoEvidencias = {
  cargando: false,
  evidencias: [],
  error: null,
};

// Manejador secuenciado independiente de React para recargas y protección contra condiciones de carrera.
export function crearCargadorEvidencias(
  obtener: (servicioId: string) => Promise<EvidenciaLavadoCliente[]>,
  alCambiar: (estado: EstadoEvidencias) => void,
) {
  let secuencia = 0;
  let servicioActual: string | null = null;
  let estado = estadoInicialEvidencias;

  const emitir = (cambio: Partial<EstadoEvidencias>) => {
    estado = { ...estado, ...cambio };
    alCambiar(estado);
  };

  return {
    reiniciar(nuevoServicioId?: string | null): void {
      secuencia++;
      servicioActual = nuevoServicioId ?? null;
      estado = estadoInicialEvidencias;
      alCambiar(estado);
    },

    async recargar(servicioId: string): Promise<void> {
      servicioActual = servicioId;
      const idSolicitud = ++secuencia;
      emitir({ cargando: true, error: null });

      try {
        const datos = await obtener(servicioId);
        if (idSolicitud === secuencia && servicioActual === servicioId) {
          emitir({ cargando: false, evidencias: datos, error: null });
        }
      } catch (err) {
        if (idSolicitud === secuencia && servicioActual === servicioId) {
          emitir({ cargando: false, error: mensajeDeError(err) });
        }
      }
    },
  };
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
  const [estado, setEstado] = useState<EstadoEvidencias>(estadoInicialEvidencias);

  const deberiaConsultar = Boolean(servicioId && tieneEvidenciasVisibles(estadoServicio));

  const cargador = useMemo(
    () => crearCargadorEvidencias(consultarEvidenciasCliente, setEstado),
    [],
  );

  const recargar = useCallback(async () => {
    if (!servicioId || !deberiaConsultar) return;
    await cargador.recargar(servicioId);
  }, [servicioId, deberiaConsultar, cargador]);

  useEffect(() => {
    if (deberiaConsultar && servicioId) {
      const timer = setTimeout(() => {
        void cargador.recargar(servicioId);
      }, 0);
      return () => {
        clearTimeout(timer);
      };
    }

    cargador.reiniciar(servicioId);
  }, [servicioId, deberiaConsultar, cargador]);

  const totalFotos = estado.evidencias.filter((e) => e.tipo === 'foto').length;
  const totalVideos = estado.evidencias.filter((e) => e.tipo === 'video').length;

  return {
    evidencias: estado.evidencias,
    cargando: estado.cargando,
    error: estado.error,
    totalFotos,
    totalVideos,
    recargar,
  };
}
