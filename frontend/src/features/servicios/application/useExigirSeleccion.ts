import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback } from 'react';
import type { SeleccionLavado } from '../domain/tipos';
import { useSeleccionLavado } from './SeleccionLavadoContext';

// Los pasos de la solicitud (HU06) parten de la selección de la HU05 (tipo de lavado y vehículo). Si no hay
// selección, se vuelve a «Reservar lavado» para elegir (RF-13). `useFocusEffect` solo actúa en la pantalla
// que está a la vista: al terminar, cuando se descarta la selección, las pantallas que quedan debajo no
// deben tirar de la navegación.
export function useExigirSeleccion(): SeleccionLavado | null {
  const { seleccion } = useSeleccionLavado();
  const router = useRouter();

  useFocusEffect(
    useCallback(() => {
      if (!seleccion) router.replace('/solicitar/reservar-lavado' as Href);
    }, [seleccion, router]),
  );

  return seleccion;
}
