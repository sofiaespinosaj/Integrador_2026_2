import { useCallback, useEffect, useRef, useState } from 'react';
import { obtenerConductorAsignado, type ConductorAsignado } from '../infrastructure/fotoPerfilApi';

// HU44 · T-19 · RF-05 — El conductor asignado al servicio del cliente: nombre completo y foto.
//  · recarga cuando cambia el CONDUCTOR o el ESTADO del servicio (la URL firmada vive 120 s y fuera de los estados con conductor visible
//    el servidor responde 404 → sin foto). Los datos guardados llevan el id del conductor al que pertenecen: si el conductor cambia,
//    lo anterior deja de verse AL INSTANTE (nunca la foto del conductor previo, B9);
//  · si la imagen no carga (URL vencida, B12) se pide una URL nueva UNA vez por conductor y estado; si vuelve a fallar se muestra el
//    ícono sin insistir (sin bucles);
//  · un fallo de red conserva lo que ya se tenía; el nombre nunca depende de este hook (viene del seguimiento);
//  · una respuesta que llega tarde (otro conductor, otro estado o pantalla cerrada) se descarta.
export function useConductorAsignado(servicioId: string, conductorId: string | null, estadoActual: string) {
  const [guardado, setGuardado] = useState<{ conductorId: string; datos: ConductorAsignado | null } | null>(null);
  const [version, setVersion] = useState(0);
  const reintentoImagen = useRef(false);

  // Cada conductor y cada estado merecen un reintento de imagen propio. (Solo toca una referencia: no cambia el estado.)
  useEffect(() => {
    reintentoImagen.current = false;
  }, [conductorId, estadoActual]);

  useEffect(() => {
    if (!conductorId) return undefined;
    let obsoleta = false;
    void (async () => {
      try {
        const nuevo = await obtenerConductorAsignado(servicioId);
        if (!obsoleta) setGuardado({ conductorId, datos: nuevo });
      } catch {
        /* se conserva lo anterior */
      }
    })();
    return () => {
      obsoleta = true;
    };
  }, [servicioId, conductorId, estadoActual, version]);

  const recargar = useCallback(() => setVersion((v) => v + 1), []);

  const alFallarImagen = useCallback(() => {
    if (reintentoImagen.current) return;
    reintentoImagen.current = true;
    setVersion((v) => v + 1);
  }, []);

  const datos = guardado !== null && guardado.conductorId === conductorId ? guardado.datos : null;
  return { datos, fotoUrl: datos?.fotoUrl ?? null, recargar, alFallarImagen };
}
