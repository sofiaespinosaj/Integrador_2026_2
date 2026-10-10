import { useCallback, useEffect, useReducer, useRef } from 'react';
import { AppState } from 'react-native';
import { CODIGO_CANCELACION_CAMBIO, CODIGO_SERVICIO_YA_AVANZO } from '../domain/cancelacion';
import { codigoHttp, cotizacionDeError, estadoHttp } from '../infrastructure/errores-http';
import { cotizarCancelacion } from '../infrastructure/servicios.api';
import { ESTADO_INICIAL_COTIZACION, reducirCotizacion } from './cotizacion-estado';

// Qué pasó con un intento de cancelar que falló, para que la pantalla decida qué mostrar.
export type ResultadoErrorCancelar = 'cambio' | 'avanzo' | 'noEncontrado' | 'otro';

// Cotización de la hoja de cancelación (HU29). Se usa DENTRO de la hoja abierta: al montarse cotiza, y vuelve a cotizar
// a demanda (`recotizar`) y cuando la app vuelve a primer plano (el costo depende de la hora, que sigue corriendo).
// Las respuestas viejas se descartan: solo cuenta la última petición.
export function useCotizacionCancelacion(servicioId: string) {
  const [estado, despachar] = useReducer(reducirCotizacion, ESTADO_INICIAL_COTIZACION);
  const ultima = useRef(0);

  // Pide la cotización sin reiniciar el estado (el efecto no hace `setState` síncrono).
  const traer = useCallback(async () => {
    const mia = ++ultima.current;
    try {
      const cotizacion = await cotizarCancelacion(servicioId);
      if (mia === ultima.current) despachar({ tipo: 'recibida', cotizacion });
    } catch (error) {
      if (mia === ultima.current) despachar({ tipo: 'fallo', estadoHttp: estadoHttp(error) });
    }
  }, [servicioId]);

  const recotizar = useCallback(() => {
    despachar({ tipo: 'recotizar' });
    void traer();
  }, [traer]);

  useEffect(() => {
    const contador = ultima;
    void traer();
    const suscripcion = AppState.addEventListener('change', (siguiente) => {
      if (siguiente === 'active') void traer();
    });
    return () => {
      // Lo que llegue después de cerrar la hoja se descarta.
      contador.current++;
      suscripcion.remove();
    };
  }, [traer]);

  // Traduce el error de POST /cancelar al estado: un cambio de costo sustituye la cotización y avisa; «ya avanzó» y 404 cierran.
  const manejarErrorCancelar = useCallback((error: unknown): ResultadoErrorCancelar => {
    const codigo = codigoHttp(error);
    const estadoDeRed = estadoHttp(error);
    if (estadoDeRed === 409 && codigo === CODIGO_CANCELACION_CAMBIO) {
      const cotizacion = cotizacionDeError(error);
      if (cotizacion) {
        ultima.current++;
        despachar({ tipo: 'cambio', cotizacion });
        return 'cambio';
      }
      // 409 de cambio sin cotización utilizable: se vuelve a pedir.
      recotizar();
      return 'cambio';
    }
    if (estadoDeRed === 409 && codigo === CODIGO_SERVICIO_YA_AVANZO) {
      despachar({ tipo: 'yaAvanzo' });
      return 'avanzo';
    }
    if (estadoDeRed === 404) {
      despachar({ tipo: 'fallo', estadoHttp: 404 });
      return 'noEncontrado';
    }
    return 'otro';
  }, [recotizar]);

  return { estado, recotizar, manejarErrorCancelar };
}
