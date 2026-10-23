import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { AvanceFinal, ComprobacionFinal } from '../domain/inspeccionFinal';
import { inspeccionFinalApi } from '../infrastructure/inspeccionFinalApi';
import { comprobarAvanceFinal } from './casosFinal';

// HU18 · T29 — Avance de la inspección FINAL para la tarjeta del conductor y el botón de entrega. Usa solo la LECTURA (GET): no abre nada.
// Aplica únicamente con el servicio en `en_camino_regreso` y se repite cada vez que la pantalla recupera el foco.
// FALLA CERRADO: un error, o una lectura que no es de este servicio, es «error»/«cargando» y NUNCA conserva un avance anterior.
export interface AvanceFinalComprobado {
  comprobacion: ComprobacionFinal;
  avance: AvanceFinal | null;
  // Vuelve a comprobar (botón «Reintentar»).
  reintentar: () => void;
}

export function useAvanceInspeccionFinal(servicioId: string | null, estado: string | null): AvanceFinalComprobado {
  const aplica = Boolean(servicioId) && estado === 'en_camino_regreso';
  const [intento, setIntento] = useState(0);
  const [guardado, setGuardado] = useState<{ servicioId: string; intento: number; comprobacion: ComprobacionFinal; avance: AvanceFinal | null } | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!aplica || !servicioId) return undefined;
      let vivo = true;
      void comprobarAvanceFinal(inspeccionFinalApi, servicioId).then((r) => {
        if (vivo) setGuardado({ servicioId, intento, ...r });
      });
      return () => {
        vivo = false;
        setGuardado(null);
      };
    }, [aplica, servicioId, intento]),
  );

  const vigente = aplica && guardado?.servicioId === servicioId && guardado.intento === intento ? guardado : null;
  return {
    comprobacion: vigente ? vigente.comprobacion : 'cargando',
    avance: vigente ? vigente.avance : null,
    reintentar: () => setIntento((n) => n + 1),
  };
}
