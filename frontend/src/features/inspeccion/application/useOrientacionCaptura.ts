import * as ScreenOrientation from 'expo-screen-orientation';
import { useEffect } from 'react';

// HU13 — La app está fija en vertical. Mientras el conductor captura o revisa una foto, la pantalla gira SOLA con el celular (sin
// forzarla): así puede sostenerlo en horizontal para los ángulos apaisados y la cámara, la silueta y el obturador se acomodan. En la
// lista, y al salir de la inspección, vuelve a vertical. Si el sistema no permite el cambio, todo sigue en la orientación actual.
export function useOrientacionCaptura(libre: boolean): void {
  useEffect(() => {
    const bloqueo = libre ? ScreenOrientation.OrientationLock.DEFAULT : ScreenOrientation.OrientationLock.PORTRAIT_UP;
    ScreenOrientation.lockAsync(bloqueo).catch(() => undefined);
  }, [libre]);

  useEffect(
    () => () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => undefined);
    },
    [],
  );
}
