import { useCallback, useRef, useState } from 'react';
import { ErrorReporteApp, MENSAJE_GENERICO } from '../domain/errores';
import { esVistaDisponible, type EntradaHallazgo, type VistaReporte } from '../domain/tipos';
import { reporteApi } from '../infrastructure/reporteApi';

// HU15 · T35 · RH15-24…RH15-26, RH15-33 — Las acciones del CONDUCTOR sobre el reporte: confirmar o descartar un hallazgo, agregar uno a mano, enviar al
// cliente y ajustar (versión nueva tras una discrepancia). Todas:
//  · se protegen del doble toque con una referencia (responde en el mismo instante; el estado tarda un ciclo);
//  · al terminar, vuelven a leer el reporte del servidor y entregan la vista nueva (la pantalla nunca inventa el estado);
//  · ante un error muestran el mensaje en español; si el servidor dice que el reporte cambió (409), también releen para mostrar la verdad.
export interface AccionesDelReporte {
  // Hay una acción en curso (deshabilita los botones).
  ocupado: boolean;
  // Hallazgo sobre el que se está confirmando o descartando.
  ocupadoHallazgoId: string | null;
  error: string | null;
  limpiarError: () => void;
  confirmar: (hallazgoId: string) => Promise<void>;
  descartar: (hallazgoId: string) => Promise<void>;
  // true si se agregó (para cerrar el formulario).
  agregar: (entrada: EntradaHallazgo) => Promise<boolean>;
  enviar: () => Promise<boolean>;
  ajustar: () => Promise<boolean>;
}

export function useAccionesReporte(servicioId: string, alActualizar: (vista: VistaReporte) => void): AccionesDelReporte {
  const [ocupado, setOcupado] = useState(false);
  const [ocupadoHallazgoId, setOcupadoHallazgoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const enCurso = useRef(false);

  const refrescar = useCallback(async () => {
    const r = await reporteApi.obtener(servicioId);
    if (esVistaDisponible(r)) alActualizar(r);
  }, [servicioId, alActualizar]);

  // Ejecuta una acción con la guarda del doble toque. Devuelve true si salió bien.
  const ejecutar = useCallback(
    async (accion: () => Promise<unknown>, hallazgoId: string | null = null): Promise<boolean> => {
      if (enCurso.current) return false;
      enCurso.current = true;
      setOcupado(true);
      setOcupadoHallazgoId(hallazgoId);
      setError(null);
      try {
        await accion();
        await refrescar();
        return true;
      } catch (e) {
        setError(e instanceof ErrorReporteApp ? e.message : MENSAJE_GENERICO);
        // El reporte cambió por otro lado (por ejemplo, ya se envió): se relee para mostrar lo que hay de verdad.
        if (e instanceof ErrorReporteApp && e.status === 409) await refrescar().catch(() => undefined);
        return false;
      } finally {
        enCurso.current = false;
        setOcupado(false);
        setOcupadoHallazgoId(null);
      }
    },
    [refrescar],
  );

  const limpiarError = useCallback(() => setError(null), []);
  const confirmar = useCallback(
    async (hallazgoId: string) => void (await ejecutar(() => reporteApi.auditarHallazgo(servicioId, hallazgoId, { estado: 'confirmado' }), hallazgoId)),
    [servicioId, ejecutar],
  );
  const descartar = useCallback(
    async (hallazgoId: string) => void (await ejecutar(() => reporteApi.auditarHallazgo(servicioId, hallazgoId, { estado: 'descartado' }), hallazgoId)),
    [servicioId, ejecutar],
  );
  const agregar = useCallback((entrada: EntradaHallazgo) => ejecutar(() => reporteApi.agregarHallazgo(servicioId, entrada)), [servicioId, ejecutar]);
  const enviar = useCallback(() => ejecutar(() => reporteApi.enviar(servicioId)), [servicioId, ejecutar]);
  const ajustar = useCallback(() => ejecutar(() => reporteApi.ajustar(servicioId)), [servicioId, ejecutar]);

  return { ocupado, ocupadoHallazgoId, error, limpiarError, confirmar, descartar, agregar, enviar, ajustar };
}
