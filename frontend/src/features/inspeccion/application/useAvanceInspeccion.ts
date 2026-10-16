import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { avanceDeVista, type AvanceInspeccion } from '../domain/avance';
import { inspeccionApi } from '../infrastructure/inspeccionApi';

// HU13 · T53 — Avance (n de los obligatorios confirmados) de la inspección del servicio, para la tarjeta del conductor. Usa solo la
// LECTURA (GET) de la inspección: no abre ni inicia nada. Se consulta únicamente con el servicio en `inspeccion_inicial` y se vuelve a
// consultar cada vez que el panel recupera el foco (por ejemplo, al volver de la pantalla de inspección).
//  · Si la lectura falla (o no trae avance), se LIMPIA el avance: la tarjeta muestra el botón sin cifra.
//  · Al perder el foco también se limpia, para que al volver no se muestre la cuenta anterior mientras llega la lectura nueva.
export function useAvanceInspeccion(
  servicioId: string | null,
  estado: string | null,
): AvanceInspeccion | null {
  const aplica = Boolean(servicioId) && estado === 'inspeccion_inicial';
  const [guardado, setGuardado] = useState<{
    servicioId: string;
    avance: AvanceInspeccion;
  } | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!aplica || !servicioId) return undefined;
      let vivo = true;
      inspeccionApi
        .obtener(servicioId)
        .then((vista) => {
          if (!vivo) return;
          const avance = avanceDeVista(vista);
          setGuardado(avance ? { servicioId, avance } : null);
        })
        .catch(() => {
          if (vivo) setGuardado(null);
        });
      return () => {
        vivo = false;
        setGuardado(null);
      };
    }, [aplica, servicioId]),
  );

  return aplica && guardado?.servicioId === servicioId ? guardado.avance : null;
}
