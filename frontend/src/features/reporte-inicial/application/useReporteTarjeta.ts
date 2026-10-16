import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { ReporteParaTarjeta } from '../domain/acciones';
import { reporteApi } from '../infrastructure/reporteApi';

// HU15 · T36 · RH15-63 — Estado del reporte de estado inicial del servicio, para la tarjeta del conductor. Solo LEE (GET): no crea nada. Se consulta únicamente
// con la inspección cerrada y se vuelve a consultar cada vez que el panel recupera el foco (por ejemplo, al volver de la pantalla del reporte).
//  · «sin reporte todavía» (404 para el conductor) = { estado: null }, para ofrecer «Elaborar reporte»;
//  · cualquier otro fallo (sin red, 5xx) LIMPIA el dato: la tarjeta queda como en la HU13, sin inventar un estado;
//  · al perder el foco también se limpia, para no mostrar el estado anterior mientras llega la lectura nueva.
export function useReporteTarjeta(servicioId: string | null, aplica: boolean): ReporteParaTarjeta | null {
  const [guardado, setGuardado] = useState<{ servicioId: string; reporte: ReporteParaTarjeta } | null>(null);
  const activo = aplica && Boolean(servicioId);

  useFocusEffect(
    useCallback(() => {
      if (!activo || !servicioId) return undefined;
      let vivo = true;
      reporteApi
        .obtener(servicioId)
        .then((r) => {
          if (!vivo) return;
          setGuardado({ servicioId, reporte: r.disponible ? { estado: r.estado, sinRespuesta: r.sinRespuesta } : { estado: null } });
        })
        .catch((e: unknown) => {
          if (!vivo) return;
          const sinReporte = typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'REPORTE_NO_ENCONTRADO';
          setGuardado(sinReporte ? { servicioId, reporte: { estado: null } } : null);
        });
      return () => {
        vivo = false;
        setGuardado(null);
      };
    }, [activo, servicioId]),
  );

  return activo && guardado?.servicioId === servicioId ? guardado.reporte : null;
}
