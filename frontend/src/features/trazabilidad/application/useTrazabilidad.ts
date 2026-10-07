import { useCallback, useEffect, useMemo, useState } from 'react';
import { getTrazabilidad } from '../infrastructure/trazabilidad.api';
import { crearCargadorTrazabilidad, estadoInicial, type EstadoTrazabilidad } from './cargadorTrazabilidad';

// Trazabilidad de un servicio: cargando / error / datos / recargar. Aplica solo la respuesta más nueva.
export function useTrazabilidad(id: string): EstadoTrazabilidad & { recargar: () => Promise<void> } {
  const [estado, setEstado] = useState<EstadoTrazabilidad>(estadoInicial);
  const cargador = useMemo(() => crearCargadorTrazabilidad(() => getTrazabilidad(id), setEstado), [id]);

  useEffect(() => {
    cargador.reiniciar();
  }, [cargador]);

  const recargar = useCallback(() => cargador.recargar(), [cargador]);
  return { ...estado, recargar };
}
