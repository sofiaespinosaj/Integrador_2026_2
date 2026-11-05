import { useState, useEffect, useCallback } from 'react';
import { adminApi } from '../api/admin.api';
import type { ConductorEnVivoDto } from '../api/tipos';
import { supabase } from '../lib/supabase';

export interface UseConductoresEnVivoResultado {
  conductores: ConductorEnVivoDto[];
  cargando: boolean;
  error: string | null;
  enLinea: boolean;
  refrescar: () => Promise<void>;
  ultimoEventoAt: Date | null;
}

/**
 * Hook para monitoreo de conductores disponibles en tiempo real (HUM3).
 * Maneja la carga inicial vía API REST y la sincronización dinámica vía Supabase Realtime
 * escuchando inserciones de telemetría GPS y cambios de estado_disponibilidad.
 */
export function useConductoresEnVivo(): UseConductoresEnVivoResultado {
  const [conductoresMap, setConductoresMap] = useState<Map<string, ConductorEnVivoDto>>(new Map());
  const [cargando, setCargando] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [enLinea, setEnLinea] = useState<boolean>(false);
  const [ultimoEventoAt, setUltimoEventoAt] = useState<Date | null>(null);

  const cargarConductores = useCallback(async (mostrarLoader = false) => {
    if (mostrarLoader) setCargando(true);
    try {
      const lista = await adminApi.getConductoresEnVivo();
      // Filtrar estrictamente solo disponibles con coordenadas válidas
      const mapa = new Map<string, ConductorEnVivoDto>();
      for (const cond of lista) {
        if (
          cond.estadoDisponibilidad === 'disponible' &&
          Number.isFinite(cond.latitud) &&
          Number.isFinite(cond.longitud)
        ) {
          mapa.set(cond.id, cond);
        }
      }
      setConductoresMap(mapa);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Error al obtener la ubicación en vivo de conductores.');
    } finally {
      if (mostrarLoader) setCargando(false);
    }
  }, []);

  useEffect(() => {
    let montado = true;

    // 1. Carga inicial
    adminApi
      .getConductoresEnVivo()
      .then((lista) => {
        if (!montado) return;
        const mapa = new Map<string, ConductorEnVivoDto>();
        for (const cond of lista) {
          if (
            cond.estadoDisponibilidad === 'disponible' &&
            Number.isFinite(cond.latitud) &&
            Number.isFinite(cond.longitud)
          ) {
            mapa.set(cond.id, cond);
          }
        }
        setConductoresMap(mapa);
        setError(null);
      })
      .catch((err: any) => {
        if (!montado) return;
        setError(err?.message || 'Error al obtener la ubicación en vivo de conductores.');
      })
      .finally(() => {
        if (montado) setCargando(false);
      });

    // 2. Suscripción a Supabase Realtime
    const canal = supabase
      .channel('hum3-monitoreo-conductores')
      // A. Escuchar nuevas coordenadas GPS emitidas por la telemetría móvil
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'ubicaciones_conductor',
        },
        (payload) => {
          if (!montado) return;
          const { conductor_id, latitud, longitud, created_at } = (payload.new as any) || {};

          if (!conductor_id || !Number.isFinite(Number(latitud)) || !Number.isFinite(Number(longitud))) {
            return;
          }

          setConductoresMap((prev) => {
            const actual = prev.get(conductor_id);
            // Si el conductor ya está registrado como disponible, actualizamos su posición suavemente
            if (!actual) return prev;

            const nuevoMapa = new Map(prev);
            nuevoMapa.set(conductor_id, {
              ...actual,
              latitud: Number(latitud),
              longitud: Number(longitud),
              ultimaActualizacion: created_at || new Date().toISOString(),
            });
            return nuevoMapa;
          });

          setUltimoEventoAt(new Date());
        },
      )
      // B. Escuchar cambios de estado en la tabla de conductores
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'conductores',
        },
        (payload) => {
          if (!montado) return;
          const { id, estado_disponibilidad, nombre, apellido, telefono } = (payload.new as any) || {};
          if (!id) return;

          setConductoresMap((prev) => {
            const nuevoMapa = new Map(prev);

            // Criterio 4: Si el estado cambia a ocupado, inactivo, o deja de ser disponible -> DESAPARECE
            if (estado_disponibilidad !== 'disponible') {
              if (nuevoMapa.has(id)) {
                nuevoMapa.delete(id);
                return nuevoMapa;
              }
              return prev;
            }

            // Si cambió a disponible y ya estaba en el mapa, actualizamos metadatos
            if (nuevoMapa.has(id)) {
              const actual = nuevoMapa.get(id)!;
              nuevoMapa.set(id, {
                ...actual,
                nombreCompleto: `${nombre ?? ''} ${apellido ?? ''}`.trim() || actual.nombreCompleto,
                telefono: telefono ?? actual.telefono,
                estadoDisponibilidad: 'disponible',
              });
              return nuevoMapa;
            }

            // Si pasó a disponible y aún no estaba en el mapa, recargamos para obtener su última coordenada
            void cargarConductores(false);
            return prev;
          });

          setUltimoEventoAt(new Date());
        },
      )
      .subscribe((status) => {
        if (!montado) return;
        setEnLinea(status === 'SUBSCRIBED');
      });

    return () => {
      montado = false;
      void supabase.removeChannel(canal);
    };
  }, [cargarConductores]);

  return {
    conductores: Array.from(conductoresMap.values()),
    cargando,
    error,
    enLinea,
    refrescar: () => cargarConductores(true),
    ultimoEventoAt,
  };
}
