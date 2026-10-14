// HU08 – Hook de suscripción en tiempo real a ofertas de asignación para conductores.
// Se suscribe a Supabase Realtime broadcast en asignaciones_ofertas_{conductorId} y asignaciones_estado.
// Maneja aceptación (First-Come, First-Served) y rechazo.

import { useEffect, useState, useCallback } from 'react';
import { obtenerSupabase } from '@/core/lib/supabase';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';
import { asignacionApi, type RespuestaAceptacion } from '../infrastructure/asignacion.api';

export interface OfertaAsignacion {
  ofertaId: string;
  servicioId: string;
  cliente: { nombre: string };
  vehiculo: { placa: string; marca: string; linea: string };
  puntoRecogida: { latitud: number; longitud: number; direccion: string };
  puntoLavado: { latitud: number; longitud: number };
  distanciaRecogidaM: number;
  tiempoEstimadoMinutos?: number;
  gananciaEstimada: number;
  creadoAt?: number;
}

export function useAsignaciones(conductorId: string | null) {
  const [ofertas, setOfertas] = useState<OfertaAsignacion[]>([]);
  const [cargando, setCargando] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!conductorId) return;

    let cancelado = false;
    const supabase = obtenerSupabase();
    console.log('[REALTIME] Subscribing to canal oferta for conductorId:', conductorId);

    // Configurar autenticación para el canal Realtime
    void tokenStorage.getAccess().then((token) => {
      if (token && !cancelado) {
        void supabase.realtime.setAuth(token).catch(() => {});
      }
    });

    // 1. Canal de ofertas dedicado para este conductor
    const canalOfertas = supabase
      .channel(`asignaciones_ofertas_${conductorId}`)
      .on('broadcast', { event: 'oferta' }, ({ payload }) => {
        if (cancelado) return;
        const nueva = payload as OfertaAsignacion;
        console.log('[REALTIME FRONTEND] Oferta recibida:', nueva);
        setOfertas((prev) => {
          // Idempotencia: evitar ofertas duplicadas
          if (prev.some((o) => o.servicioId === nueva.servicioId || o.ofertaId === nueva.ofertaId)) {
            return prev;
          }
          return [{ ...nueva, creadoAt: Date.now() }, ...prev];
        });
      })
      // Compatibilidad con canal previo
      .on('broadcast', { event: 'nueva_oferta' }, ({ payload }) => {
        if (cancelado) return;
        const nueva = payload as OfertaAsignacion;
        console.log('[REALTIME FRONTEND] Nueva oferta recibida (compat):', nueva);
        setOfertas((prev) => {
          if (prev.some((o) => o.servicioId === nueva.servicioId || o.ofertaId === nueva.ofertaId)) {
            return prev;
          }
          return [{ ...nueva, creadoAt: Date.now() }, ...prev];
        });
      })
      .subscribe();

    // 2. Canal de estado para enterarse cuando el servicio sea tomado o cambie
    const canalEstado = supabase
      .channel('asignaciones_estado')
      .on('broadcast', { event: 'estado' }, ({ payload }) => {
        if (cancelado) return;
        const info = payload as { servicioId: string; nuevoEstado: string };
        if (info.servicioId) {
          // Si otro conductor ya ganó el servicio, retirarlo inmediatamente de la lista local
          setOfertas((prev) => prev.filter((o) => o.servicioId !== info.servicioId));
        }
      })
      .subscribe();

    return () => {
      cancelado = true;
      void supabase.removeChannel(canalOfertas);
      void supabase.removeChannel(canalEstado);
    };
  }, [conductorId]);

  /**
   * Intenta adjudicarse el servicio ante el backend con lock optimista.
   */
  const aceptar = useCallback(
    async (servicioId: string): Promise<RespuestaAceptacion> => {
      setTimeout(() => {
        setCargando((prev) => ({ ...prev, [servicioId]: true }));
      }, 0);

      try {
        const resultado = await asignacionApi.aceptar(servicioId);
        if (resultado.ok) {
          // Adjudicación exitosa: remover oferta de la cola
          setTimeout(() => {
            setOfertas((prev) => prev.filter((o) => o.servicioId !== servicioId));
          }, 0);
        }
        return resultado;
      } finally {
        setTimeout(() => {
          setCargando((prev) => ({ ...prev, [servicioId]: false }));
        }, 0);
      }
    },
    [],
  );

  /**
   * Rechaza la oferta y la quita de la lista local inmediatamente de manera asíncrona.
   */
  const rechazar = useCallback(
    async (servicioId: string): Promise<void> => {
      // Posponer la actualización del estado local fuera del ciclo de renderizado sincrónico
      setTimeout(() => {
        setCargando((prev) => ({ ...prev, [servicioId]: true }));
        setOfertas((prev) => prev.filter((o) => o.servicioId !== servicioId));
      }, 0);

      try {
        await asignacionApi.rechazar(servicioId);
      } finally {
        setTimeout(() => {
          setCargando((prev) => ({ ...prev, [servicioId]: false }));
        }, 0);
      }
    },
    [],
  );

  return {
    ofertas,
    setOfertas,
    aceptar,
    rechazar,
    cargando,
  };
}
