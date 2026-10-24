import { useCallback, useRef, useState } from 'react';
import { ErrorComparativoApp, MENSAJE_GENERICO } from '../domain/errores';
import type { EntradaAuditoria, EntradaDiferencia, VistaComparativo } from '../domain/tipos';
import { comparativoApi } from '../infrastructure/comparativoApi';

// HU19 · T37 · RH19-28, RH19-35, RH19-36 — Las acciones del CONDUCTOR sobre el reporte comparativo: confirmar, corregir, descartar o reabrir una diferencia,
// agregar una a mano, marcar un ángulo «igual», «Confirmar los N sin diferencias» y confirmar el reporte. Todas:
//  · se protegen del doble toque con una referencia (responde en el mismo instante; el estado tarda un ciclo);
//  · al terminar, vuelven a leer el reporte del servidor y entregan la vista nueva (la pantalla nunca inventa el estado);
//  · ante un error muestran el mensaje en español; si el servidor dice que el reporte cambió (409), también releen para mostrar la verdad.
export interface AccionesDelComparativo {
  // Hay una acción en curso (deshabilita los botones).
  ocupado: boolean;
  // Diferencia o ángulo sobre el que se está actuando.
  ocupadoId: string | null;
  error: string | null;
  limpiarError: () => void;
  auditar: (diferenciaId: string, entrada: EntradaAuditoria) => Promise<boolean>;
  // true si se agregó (para cerrar el formulario).
  agregar: (entrada: EntradaDiferencia) => Promise<boolean>;
  marcarAngulo: (angulo: string, marca: 'igual' | 'pendiente') => Promise<boolean>;
  confirmarSinDiferencias: () => Promise<boolean>;
  confirmarReporte: () => Promise<boolean>;
}

export function useAccionesComparativo(servicioId: string, alActualizar: (vista: VistaComparativo) => void): AccionesDelComparativo {
  const [ocupado, setOcupado] = useState(false);
  const [ocupadoId, setOcupadoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const enCurso = useRef(false);

  const refrescar = useCallback(async () => {
    alActualizar(await comparativoApi.obtener(servicioId));
  }, [servicioId, alActualizar]);

  // Ejecuta una acción con la guarda del doble toque. Devuelve true si salió bien.
  const ejecutar = useCallback(
    async (accion: () => Promise<unknown>, id: string | null = null): Promise<boolean> => {
      if (enCurso.current) return false;
      enCurso.current = true;
      setOcupado(true);
      setOcupadoId(id);
      setError(null);
      try {
        await accion();
        await refrescar();
        return true;
      } catch (e) {
        setError(e instanceof ErrorComparativoApp ? e.message : MENSAJE_GENERICO);
        // El reporte cambió por otro lado (por ejemplo, ya se confirmó): se relee para mostrar lo que hay de verdad.
        if (e instanceof ErrorComparativoApp && e.status === 409) await refrescar().catch(() => undefined);
        return false;
      } finally {
        enCurso.current = false;
        setOcupado(false);
        setOcupadoId(null);
      }
    },
    [refrescar],
  );

  const limpiarError = useCallback(() => setError(null), []);
  const auditar = useCallback((diferenciaId: string, entrada: EntradaAuditoria) => ejecutar(() => comparativoApi.auditar(servicioId, diferenciaId, entrada), diferenciaId), [servicioId, ejecutar]);
  const agregar = useCallback((entrada: EntradaDiferencia) => ejecutar(() => comparativoApi.agregar(servicioId, entrada), entrada.angulo), [servicioId, ejecutar]);
  const marcarAngulo = useCallback((angulo: string, marca: 'igual' | 'pendiente') => ejecutar(() => comparativoApi.marcarAngulo(servicioId, angulo, marca), angulo), [servicioId, ejecutar]);
  const confirmarSinDiferencias = useCallback(() => ejecutar(() => comparativoApi.confirmarSinDiferencias(servicioId)), [servicioId, ejecutar]);
  const confirmarReporte = useCallback(() => ejecutar(() => comparativoApi.confirmar(servicioId)), [servicioId, ejecutar]);

  return { ocupado, ocupadoId, error, limpiarError, auditar, agregar, marcarAngulo, confirmarSinDiferencias, confirmarReporte };
}
