import { useCallback, useRef, useState } from 'react';
import type { Coordenadas } from '../domain/solicitud';
import { aErrorUbicacion, pedirUbicacionUnaVez, type ErrorUbicacion } from '../infrastructure/ubicacion';

// «Usar mi ubicación actual» para la pantalla de editar: UNA sola lectura por acción de la persona (sin
// seguimiento), con el error ya traducido a español. Un doble toque no lanza dos lecturas. Las coordenadas no
// se guardan aquí ni se registran: las recibe quien llama.
export function useUbicacionActual() {
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<ErrorUbicacion | null>(null);
  const enCurso = useRef(false);

  const pedir = useCallback(async (): Promise<Coordenadas | null> => {
    if (enCurso.current) return null;
    enCurso.current = true;
    setCargando(true);
    setError(null);
    try {
      return await pedirUbicacionUnaVez();
    } catch (e) {
      setError(aErrorUbicacion(e));
      return null;
    } finally {
      enCurso.current = false;
      setCargando(false);
    }
  }, []);

  return { cargando, error, pedir };
}
