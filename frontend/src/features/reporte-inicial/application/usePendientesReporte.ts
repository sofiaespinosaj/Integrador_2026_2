import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { PendienteDelCliente } from '../domain/tipos';
import { reporteApi } from '../infrastructure/reporteApi';

// HU15 · T38 · RH15-36, RH15-72 — Los reportes que el CLIENTE todavía no respondió (de sus servicios): de ahí salen los banners. Se consulta cada vez que la pantalla
// recupera el foco (por ejemplo, al volver de responder, y entonces el banner desaparece). Un fallo deja la lista vacía: el banner simplemente no aparece, sin
// molestar con un error. Solo LEE.
export function usePendientesReporte(activo: boolean): { pendientes: PendienteDelCliente[]; recargar: () => Promise<void> } {
  const [pendientes, setPendientes] = useState<PendienteDelCliente[]>([]);

  const recargar = useCallback(async () => {
    try {
      setPendientes(await reporteApi.pendientes());
    } catch {
      setPendientes([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!activo) return undefined;
      let vivo = true;
      reporteApi
        .pendientes()
        .then((p) => vivo && setPendientes(p))
        .catch(() => vivo && setPendientes([]));
      return () => {
        vivo = false;
      };
    }, [activo]),
  );

  return { pendientes: activo ? pendientes : [], recargar };
}
