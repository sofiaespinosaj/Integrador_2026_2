import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { EstadoParaPantalla } from '../domain/tipos';
import { comparativoApi } from '../infrastructure/comparativoApi';

// HU19 · T57, T58 · RH19-36, RH19-72 — El estado liviano del reporte comparativo de un servicio (GET …/estado): de ahí salen el aviso del cliente («tienes un reporte por
// revisar») y el botón de entrega del conductor. Se consulta cada vez que la pantalla recupera el foco. Un fallo deja el estado en nulo: el aviso simplemente no aparece
// (no inventa estado ni molesta con un error). Solo LEE.
export function useEstadoReporteComparativo(servicioId: string, activo: boolean): { estado: EstadoParaPantalla | null; recargar: () => Promise<void> } {
  const [estado, setEstado] = useState<EstadoParaPantalla | null>(null);

  const recargar = useCallback(async () => {
    try {
      setEstado(await comparativoApi.estado(servicioId));
    } catch {
      setEstado(null);
    }
  }, [servicioId]);

  useFocusEffect(
    useCallback(() => {
      if (!activo) return undefined;
      let vivo = true;
      comparativoApi
        .estado(servicioId)
        .then((e) => vivo && setEstado(e))
        .catch(() => vivo && setEstado(null));
      return () => {
        vivo = false;
      };
    }, [servicioId, activo]),
  );

  return { estado: activo ? estado : null, recargar };
}
