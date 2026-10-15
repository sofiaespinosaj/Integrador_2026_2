import * as ScreenOrientation from 'expo-screen-orientation';
import { useEffect } from 'react';
import type { Orientacion } from '../domain/tipos';

// HU13 — La app está fija en vertical. Mientras se captura un ángulo que pide foto horizontal («apaisada»), la pantalla se bloquea en
// horizontal para que la cámara, la silueta y el obturador giren con el celular; al salir de la captura vuelve a vertical. Los demás
// ángulos se capturan en vertical. Si el sistema no permite el bloqueo, la captura sigue funcionando en la orientación actual.
export function useOrientacionCaptura(orientacion: Orientacion): void {
  useEffect(() => {
    const bloqueo = orientacion === 'apaisada' ? ScreenOrientation.OrientationLock.LANDSCAPE : ScreenOrientation.OrientationLock.PORTRAIT_UP;
    ScreenOrientation.lockAsync(bloqueo).catch(() => undefined);
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => undefined);
    };
  }, [orientacion]);
}
