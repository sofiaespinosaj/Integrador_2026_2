import { useCallback, useReducer, useRef } from 'react';
import { mensajeDeError } from '@/core/api/client';
import { reducirSeccion, seccionInicial, type EstadoSeccion } from '../domain/seccion';

// Carga una sección de Inicio con su propio estado (cargando / error / listo): lo que falle aquí no toca a las otras
// secciones. `cargador` debe ser estable (una función de módulo): si cambia en cada render, `cargar` también.
// Solo cuenta la última petición: una respuesta que llega tarde y fuera de orden se descarta.
export function useSeccion<T>(cargador: () => Promise<T>): { estado: EstadoSeccion<T>; cargar: () => Promise<void> } {
  const [estado, despachar] = useReducer(reducirSeccion<T>, undefined, seccionInicial<T>);
  const ultima = useRef(0);

  const cargar = useCallback(async () => {
    const numero = ++ultima.current;
    despachar({ tipo: 'cargar' });
    try {
      const datos = await cargador();
      if (numero === ultima.current) despachar({ tipo: 'exito', datos });
    } catch (error) {
      if (numero === ultima.current) despachar({ tipo: 'fallo', mensaje: mensajeDeError(error) });
    }
  }, [cargador]);

  return { estado, cargar };
}
