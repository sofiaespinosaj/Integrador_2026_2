import { useCallback, useRef, useState } from 'react';
import { mensajeDeError } from '@/core/api/client';
import { aceptar, estadoAceptacion } from '@/core/legal/aceptaciones';
import {
  esVersionNoVigente,
  mensajeVersionNueva,
  puedeSolicitarPolitica,
  type EstadoPolitica,
  type FasePolitica,
} from '../domain/politica-servicio';
import { estadoHttp } from '../infrastructure/errores-http';

export type ResultadoAceptacion = 'ok' | 'cambio' | 'error';

const MSG_SIN_VERSION = 'Por ahora no se puede solicitar: no pudimos cargar la política de servicio';
const MSG_RECARGA_FALLIDA =
  'No pudimos comprobar la política de servicio. Revisa tu conexión; te mostramos lo último que conocíamos';
const MSG_CAMBIO_SIN_VERSION = 'La política de servicio se actualizó. Léela y acéptala para continuar';
const MSG_REINTENTAR = 'No pudimos confirmar la política de servicio. Inténtalo de nuevo';

// Aceptación de la política de servicio en el resumen (HU28): consulta el estado, lleva la casilla (siempre sin
// marcar al empezar), registra la aceptación con la versión que se mostró y reacciona a los cambios de versión.
// La decisión de qué es válido es del servidor; aquí solo se coordina la pantalla. No guarda nada en disco ni usa
// el reloj del teléfono, y no usa `useEffect`: `resumen.tsx` llama `cargar` desde su `useFocusEffect`.
export function usePoliticaServicio() {
  const [fase, setFase] = useState<FasePolitica>('cargando');
  const [estado, setEstado] = useState<EstadoPolitica | null>(null);
  const [marcada, setMarcadaEstado] = useState(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  // Cambio de versión, fallo de red al aceptar o recarga fallida: un texto bajo la casilla.
  const [aviso, setAviso] = useState<string | null>(null);
  const [aceptando, setAceptando] = useState(false);
  // El último intento de aceptar falló por la red o el servidor: el botón de solicitar pasa a «Reintentar».
  const [falloAceptar, setFalloAceptar] = useState(false);
  // Lo último que se sabe del servidor, para comparar versiones sin depender de un cierre desactualizado.
  const ultimo = useRef<EstadoPolitica | null>(null);

  const guardar = useCallback((nuevo: EstadoPolitica) => {
    ultimo.current = nuevo;
    setEstado(nuevo);
  }, []);

  // GET /aceptaciones/estado?tipo=servicio. Si la versión vigente cambió desde la última consulta, desmarca la casilla.
  const cargar = useCallback(async (): Promise<EstadoPolitica | null> => {
    try {
      const e = await estadoAceptacion('servicio');
      const nuevo: EstadoPolitica = { aceptada: e.aceptada, versionVigente: e.versionVigente, aceptadoAt: e.aceptadoAt ?? null };
      const previo = ultimo.current;
      guardar(nuevo);
      if (previo && previo.versionVigente !== nuevo.versionVigente) setMarcadaEstado(false);
      setErrorCarga(null);
      setFase('listo');
      return nuevo;
    } catch (error) {
      if (ultimo.current) {
        // Ya hay estado en pantalla: se conserva y solo se avisa (al solicitar, el servidor valida de nuevo).
        setAviso(MSG_RECARGA_FALLIDA);
      } else {
        setErrorCarga(estadoHttp(error) === 404 ? MSG_SIN_VERSION : mensajeDeError(error));
        setFase('error');
      }
      return null;
    }
  }, [guardar]);

  const marcar = useCallback((valor: boolean) => {
    setMarcadaEstado(valor);
    setAviso(null);
  }, []);

  // Antes de crear el servicio: si la versión vigente no está aceptada, la registra con la versión que se mostró.
  // 'ok' → se puede enviar la solicitud; 'cambio' → la versión cambió (casilla desmarcada y aviso); 'error' → no se
  // pudo registrar (aviso en pantalla). Nunca lanza.
  const aceptarSiHaceFalta = useCallback(async (): Promise<ResultadoAceptacion> => {
    const actual = ultimo.current;
    if (!actual) return 'error';
    if (actual.aceptada) return 'ok';

    setAceptando(true);
    setAviso(null);
    setFalloAceptar(false);
    try {
      const registrada = await aceptar('servicio', actual.versionVigente);
      guardar({ aceptada: true, versionVigente: registrada.version, aceptadoAt: registrada.aceptadoAt });
      return 'ok';
    } catch (error) {
      if (esVersionNoVigente(error)) {
        const nuevo = await cargar();
        setMarcadaEstado(false);
        setAviso(nuevo ? mensajeVersionNueva(nuevo.versionVigente) : MSG_CAMBIO_SIN_VERSION);
        return 'cambio';
      }
      setAviso(mensajeDeError(error));
      setFalloAceptar(true);
      return 'error';
    } finally {
      setAceptando(false);
    }
  }, [cargar, guardar]);

  // El servidor rechazó la solicitud con el código de política pendiente: se vuelve a consultar, se desmarca la casilla
  // y se muestra la versión a aceptar. Lo escrito en la solicitud no se toca.
  const alPoliticaPendiente = useCallback(async (): Promise<void> => {
    const nuevo = await cargar();
    setMarcadaEstado(false);
    if (nuevo) {
      setAviso(nuevo.aceptada ? MSG_REINTENTAR : mensajeVersionNueva(nuevo.versionVigente));
      return;
    }
    // No se pudo volver a consultar: se da por no aceptada para no repetir el mismo rechazo.
    if (ultimo.current) guardar({ ...ultimo.current, aceptada: false, aceptadoAt: null });
    setAviso(MSG_CAMBIO_SIN_VERSION);
  }, [cargar, guardar]);

  return {
    fase,
    estado,
    marcada,
    errorCarga,
    aviso,
    aceptando,
    falloAceptar,
    puedeSolicitar: puedeSolicitarPolitica(fase, estado, marcada),
    cargar,
    marcar,
    aceptarSiHaceFalta,
    alPoliticaPendiente,
  };
}

export type PoliticaServicioEstado = ReturnType<typeof usePoliticaServicio>;
