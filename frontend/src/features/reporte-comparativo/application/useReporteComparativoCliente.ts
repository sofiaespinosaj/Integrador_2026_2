import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ErrorComparativoApp, MENSAJE_GENERICO } from '../domain/errores';
import type { VistaComparativoCliente } from '../domain/tipos';
import { comparativoApi } from '../infrastructure/comparativoApi';

// HU19 · T57 · RH19-40 a RH19-44 — Carga el reporte comparativo para el CLIENTE. Solo LEE: nunca lo crea (lo crea el conductor o el barrido). Se vuelve a leer cada vez que la
// pantalla recupera el foco (por ejemplo, al volver de responder). Antes de que el conductor confirme, el servidor responde 404: no es un error, es «todavía no hay reporte»
// (`vista` nula). Un fallo al recargar NO borra lo que ya se ve: se avisa y se muestra lo último que se conocía.
export type FaseCliente = 'cargando' | 'listo' | 'error';

export interface ReporteClienteCargado {
  fase: FaseCliente;
  vista: VistaComparativoCliente | null;
  // Mensaje en español cuando fase = 'error'.
  error: string;
  // Falló una recarga pero ya había datos en pantalla.
  recargaFallida: boolean;
  recargar: () => Promise<void>;
}

export function useReporteComparativoCliente(servicioId: string): ReporteClienteCargado {
  const [fase, setFase] = useState<FaseCliente>('cargando');
  const [vista, setVista] = useState<VistaComparativoCliente | null>(null);
  const [error, setError] = useState('');
  const [recargaFallida, setRecargaFallida] = useState(false);
  const hayVista = useRef(false);

  const recargar = useCallback(async () => {
    try {
      const v = await comparativoApi.obtenerComoCliente(servicioId);
      hayVista.current = true;
      setVista(v);
      setRecargaFallida(false);
      setFase('listo');
    } catch (e) {
      if (e instanceof ErrorComparativoApp && e.code === 'REPORTE_NO_ENCONTRADO') {
        hayVista.current = false;
        setVista(null);
        setRecargaFallida(false);
        setFase('listo');
      } else if (hayVista.current) {
        setRecargaFallida(true);
      } else {
        setError(e instanceof ErrorComparativoApp ? e.message : MENSAJE_GENERICO);
        setFase('error');
      }
    }
  }, [servicioId]);

  useFocusEffect(
    useCallback(() => {
      void recargar();
    }, [recargar]),
  );

  return { fase, vista, error, recargaFallida, recargar };
}
