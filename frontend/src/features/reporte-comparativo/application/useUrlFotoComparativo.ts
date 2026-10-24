import { useCallback, useEffect, useState } from 'react';
import { esperaParaRenovarUrlMs } from '@/features/reporte-inicial/domain/formulario';
import { comparativoApi } from '../infrastructure/comparativoApi';

// HU19 · T37 · RH19-28 — La URL firmada de una foto del reporte comparativo (vive 180 s). Se pide al servidor, se usa solo en memoria (nunca se guarda ni se registra) y
// se renueva 30 s antes de que venza con un temporizador (nunca con el reloj del teléfono). Si la renovación falla se sigue mostrando la que ya había mientras dure.
// `reintentar` vuelve a pedirla tras un error.
export type EstadoUrl = 'cargando' | 'lista' | 'error';

export interface UrlDeFoto {
  uri: string | null;
  estado: EstadoUrl;
  reintentar: () => void;
}

export function useUrlFotoComparativo(servicioId: string, fotoId: string): UrlDeFoto {
  const [uri, setUri] = useState<string | null>(null);
  const [estado, setEstado] = useState<EstadoUrl>('cargando');
  // Cada reintento reinicia el efecto.
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let activo = true;
    let temporizador: ReturnType<typeof setTimeout> | null = null;

    const pedir = () => {
      comparativoApi
        .url(servicioId, fotoId)
        .then((r) => {
          if (!activo) return;
          setUri(r.url);
          setEstado('lista');
          temporizador = setTimeout(pedir, esperaParaRenovarUrlMs(r.expiraEnSegundos));
        })
        .catch(() => {
          if (!activo) return;
          // Con una URL ya cargada el error de la renovación no la quita; sin ella, se avisa y se ofrece reintentar.
          setEstado((anterior) => (anterior === 'lista' ? 'lista' : 'error'));
        });
    };
    pedir();

    return () => {
      activo = false;
      if (temporizador !== null) clearTimeout(temporizador);
    };
  }, [servicioId, fotoId, intento]);

  const reintentar = useCallback(() => {
    setEstado('cargando');
    setIntento((n) => n + 1);
  }, []);

  return { uri, estado, reintentar };
}
