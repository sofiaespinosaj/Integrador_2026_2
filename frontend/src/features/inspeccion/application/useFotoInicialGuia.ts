import { useEffect, useState } from 'react';
import type { GuiaFotoInicial } from '../domain/tiposFinal';
import { inspeccionFinalApi } from '../infrastructure/inspeccionFinalApi';
import { msHastaRefrescarGuia } from './casosFinal';

// HU18 · T29 — Foto de la inspección inicial de un ángulo, como guía junto a la cámara. Pide una URL firmada y la renueva antes de que
// expire. Si no hay foto o la lectura falla, devuelve null: la guía es una ayuda y nunca bloquea la captura.
export function useFotoInicialGuia(servicioId: string, angulo: string | null, activo: boolean): string | null {
  const [guardada, setGuardada] = useState<{ servicioId: string; angulo: string; url: string } | null>(null);

  useEffect(() => {
    if (!activo || !angulo) return undefined;
    let vivo = true;
    let temporizador: ReturnType<typeof setTimeout> | undefined;

    const pedir = (): void => {
      inspeccionFinalApi
        .fotoInicial(servicioId, angulo)
        .then((guia: GuiaFotoInicial) => {
          if (!vivo) return;
          if (!guia.disponible) {
            setGuardada(null);
            return;
          }
          setGuardada({ servicioId, angulo, url: guia.url });
          const espera = msHastaRefrescarGuia(guia.expiraEnSegundos);
          if (espera !== null) temporizador = setTimeout(pedir, espera);
        })
        .catch(() => {
          if (vivo) setGuardada(null);
        });
    };
    pedir();

    return () => {
      vivo = false;
      if (temporizador) clearTimeout(temporizador);
    };
  }, [servicioId, angulo, activo]);

  return activo && guardada?.servicioId === servicioId && guardada.angulo === angulo ? guardada.url : null;
}
