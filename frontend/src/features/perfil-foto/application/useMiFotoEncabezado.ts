import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { obtenerMiFoto } from '../infrastructure/fotoPerfilApi';
import { suscribirseACambiosDeFoto, versionDeFoto } from './fotoPerfilAviso';

// HU44 — La foto de perfil propia para el encabezado de Inicio (cliente y conductor), al lado de la campana.
//  · se pide al abrir la pantalla y al volver a ella (por ejemplo desde el perfil), pero NO en cada visita: la URL firmada vive 5 minutos, así
//    que solo se vuelve a pedir si cambió la foto (el perfil avisa) o si la que se tiene ya tiene más de 4 minutos;
//  · si la imagen no carga (URL vencida) se pide una nueva UNA vez por visita; si falla, se muestran las iniciales (sin bucles);
//  · un fallo de red conserva lo que ya se tenía; sin foto, `url` es null y el encabezado muestra las iniciales de siempre.
const EDAD_MAXIMA_MS = 4 * 60 * 1000;

export function useMiFotoEncabezado() {
  const [url, setUrl] = useState<string | null>(null);
  const [reintento, setReintento] = useState(0);
  const ultimaCarga = useRef<{ version: number; en: number } | null>(null);
  const reintentoImagen = useRef(false);
  const version = useSyncExternalStore(suscribirseACambiosDeFoto, versionDeFoto, versionDeFoto);

  useFocusEffect(
    useCallback(() => {
      reintentoImagen.current = false;
      const previa = ultimaCarga.current;
      const vigente = previa !== null && previa.version === version && Date.now() - previa.en < EDAD_MAXIMA_MS;
      if (vigente && reintento === 0) return undefined;
      let obsoleta = false;
      void (async () => {
        try {
          const foto = await obtenerMiFoto();
          if (obsoleta) return;
          ultimaCarga.current = { version, en: Date.now() };
          setUrl(foto.url);
        } catch {
          /* se conserva lo anterior */
        }
      })();
      return () => {
        obsoleta = true;
      };
    }, [version, reintento]),
  );

  const alFallarImagen = useCallback(() => {
    if (reintentoImagen.current) return;
    reintentoImagen.current = true;
    ultimaCarga.current = null;
    setReintento((r) => r + 1);
  }, []);

  return { url, alFallarImagen };
}
