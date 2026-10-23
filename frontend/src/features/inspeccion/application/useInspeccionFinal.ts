import { useCallback, useEffect, useReducer, useRef } from 'react';
import { ErrorInspeccionApp } from '../domain/errores';
import { ESTADO_INICIAL_FINAL, reducirInspeccionFinal, type EstadoInspeccionFinal } from '../domain/estadoFinal';
import type { VistaInspeccionFinal } from '../domain/tiposFinal';
import { inspeccionFinalApi } from '../infrastructure/inspeccionFinalApi';
import { cargarInspeccionFinal, ejecutarOperacion } from './casosFinal';

// HU18 · T29 — Carga la inspección FINAL de un servicio: la abre o la retoma (idempotente) y deja el avance guardado en la base. Si el
// servicio ya no está en camino de regreso solo se LEE (modo consulta). Conserva la última vista y no guarda nada para después (D18).
export interface InspeccionFinalCargada extends EstadoInspeccionFinal {
  recargar: () => Promise<void>;
  // Reemplaza la vista sin ir a la red (por ejemplo, tras cerrar).
  actualizarVista: (vista: VistaInspeccionFinal) => void;
  // Ejecuta una escritura (cerrar, excepciones) y marca «sin conexión» si falla por la red; el error se vuelve a lanzar.
  operar: <T>(accion: () => Promise<T>) => Promise<T>;
}

const MENSAJE_CARGA = 'No pudimos cargar la inspección final. Intenta de nuevo.';

export function useInspeccionFinal(servicioId: string): InspeccionFinalCargada {
  const [estado, avisar] = useReducer(reducirInspeccionFinal, ESTADO_INICIAL_FINAL);
  const montado = useRef(true);

  const traer = useCallback(async () => {
    try {
      const { vista, lectura } = await cargarInspeccionFinal(inspeccionFinalApi, servicioId);
      if (montado.current) avisar({ tipo: 'ok', vista, lectura });
    } catch (e) {
      if (montado.current) {
        avisar({ tipo: 'fallo', mensaje: e instanceof ErrorInspeccionApp ? e.message : MENSAJE_CARGA, codigo: e instanceof ErrorInspeccionApp ? e.code : 'NO_DISPONIBLE' });
      }
    }
  }, [servicioId]);

  // Carga inicial: el estado ya parte en «cargando», así que aquí solo se escribe estado al RESPONDER.
  useEffect(() => {
    montado.current = true;
    void traer();
    return () => {
      montado.current = false;
    };
  }, [traer]);

  const recargar = useCallback(async () => {
    avisar({ tipo: 'cargando' });
    await traer();
  }, [traer]);

  const actualizarVista = useCallback((vista: VistaInspeccionFinal) => avisar({ tipo: 'vista', vista }), []);

  const operar = useCallback(
    <T,>(accion: () => Promise<T>) => ejecutarOperacion(accion, (evento) => montado.current && avisar(evento)),
    [],
  );

  return { ...estado, recargar, actualizarVista, operar };
}
