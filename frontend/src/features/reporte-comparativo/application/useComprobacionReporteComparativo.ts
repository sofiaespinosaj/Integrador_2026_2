import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { ComprobacionFinal } from '@/features/inspeccion/domain/inspeccionFinal';
import type { EstadoParaPantalla } from '../domain/tipos';
import { comparativoApi } from '../infrastructure/comparativoApi';

// HU19 · T58 · RH19-50, CA 36 — La comprobación del reporte comparativo para el botón de entrega del conductor. Usa solo la LECTURA (GET …/estado): no crea nada. Aplica únicamente con el
// servicio en `en_camino_regreso` y se repite cada vez que la pantalla recupera el foco (así, cuando el cliente valida, el botón se habilita al volver). FALLA CERRADO: un error, o una
// lectura que no es de este servicio, es «error»/«cargando» y NUNCA conserva un estado anterior.
export interface ReporteComprobado {
  comprobacion: ComprobacionFinal;
  estado: EstadoParaPantalla['estado'] | null;
  // Vuelve a comprobar (botón «Reintentar»).
  reintentar: () => void;
}

export function useComprobacionReporteComparativo(servicioId: string | null, aplicaAlEstado: boolean): ReporteComprobado {
  const aplica = Boolean(servicioId) && aplicaAlEstado;
  const [intento, setIntento] = useState(0);
  const [guardado, setGuardado] = useState<{ servicioId: string; intento: number; comprobacion: ComprobacionFinal; estado: EstadoParaPantalla['estado'] | null } | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!aplica || !servicioId) return undefined;
      let vivo = true;
      comparativoApi
        .estado(servicioId)
        .then((r) => vivo && setGuardado({ servicioId, intento, comprobacion: 'ok', estado: r.estado }))
        .catch(() => vivo && setGuardado({ servicioId, intento, comprobacion: 'error', estado: null }));
      return () => {
        vivo = false;
        setGuardado(null);
      };
    }, [aplica, servicioId, intento]),
  );

  const vigente = aplica && guardado?.servicioId === servicioId && guardado.intento === intento ? guardado : null;
  return {
    comprobacion: vigente ? vigente.comprobacion : 'cargando',
    estado: vigente ? vigente.estado : null,
    reintentar: () => setIntento((n) => n + 1),
  };
}
