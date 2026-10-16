import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { AvisoDelConductor } from '../domain/tipos';
import { reporteApi } from '../infrastructure/reporteApi';

// HU15 · T36 · RH15-78 — Avisos del conductor: las respuestas del cliente que todavía no marcó como vistas (banner del panel). Se consultan cada vez que el
// panel recupera el foco; un fallo deja la lista vacía (el banner simplemente no aparece). Marcar como visto lo hace la pantalla del reporte al abrirla.
export function useAvisosReporte(activo: boolean): AvisoDelConductor[] {
  const [avisos, setAvisos] = useState<AvisoDelConductor[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (!activo) return undefined;
      let vivo = true;
      reporteApi
        .avisos()
        .then((a) => vivo && setAvisos(a))
        .catch(() => vivo && setAvisos([]));
      return () => {
        vivo = false;
      };
    }, [activo]),
  );

  return activo ? avisos : [];
}
