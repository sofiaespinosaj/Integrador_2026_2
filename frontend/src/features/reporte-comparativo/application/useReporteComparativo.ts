import { useCallback, useEffect, useRef, useState } from 'react';
import { iniciarConsultaPeriodica } from '@/features/reporte-inicial/application/consultaPeriodica';
import { intervaloDeConsultaMs } from '../domain/acciones';
import { ErrorComparativoApp } from '../domain/errores';
import type { VistaComparativo } from '../domain/tipos';
import { comparativoApi } from '../infrastructure/comparativoApi';

// HU19 · T37 · RH19-28 — Carga el reporte comparativo de un servicio para el CONDUCTOR: lo crea o lo retoma (idempotente) y, mientras el servidor lo genera, vuelve a
// preguntar cada 3 s (con temporizadores, nunca con el reloj del teléfono; fuera de `generando` no sondea). Si el servicio ya no está en camino de regreso (409),
// solo LEE el reporte (modo consulta). Un fallo de red durante la consulta no borra lo que ya se ve: se marca «sin conexión» y se sigue intentando.
export type EstadoCarga = 'cargando' | 'lista' | 'error';

export interface ComparativoCargado {
  estado: EstadoCarga;
  vista: VistaComparativo | null;
  // Mensaje en español cuando estado = 'error'.
  error: string | null;
  // Código del error de la carga (por ejemplo SIN_COMPARACION), para que la pantalla muestre el aviso adecuado.
  codigoError: string | null;
  // true cuando la última consulta no llegó al servidor (se sigue intentando).
  sinConexion: boolean;
  // true si solo se puede consultar (el servicio ya no está en camino de regreso).
  soloLectura: boolean;
  recargar: () => Promise<void>;
  // Reemplaza la vista sin ir a la red (por ejemplo, tras confirmar).
  actualizarVista: (vista: VistaComparativo) => void;
}

const MENSAJE_CARGA = 'No pudimos cargar el reporte comparativo. Intenta de nuevo.';

export function useReporteComparativo(servicioId: string): ComparativoCargado {
  const [estado, setEstado] = useState<EstadoCarga>('cargando');
  const [vista, setVista] = useState<VistaComparativo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [codigoError, setCodigoError] = useState<string | null>(null);
  const [sinConexion, setSinConexion] = useState(false);
  const [soloLectura, setSoloLectura] = useState(false);
  const montado = useRef(true);

  // Crea o retoma; si el servicio ya no está en camino de regreso (409) solo lee.
  const traer = useCallback(async (): Promise<{ v: VistaComparativo; lectura: boolean }> => {
    try {
      return { v: (await comparativoApi.crear(servicioId)).vista, lectura: false };
    } catch (e) {
      if (e instanceof ErrorComparativoApp && e.code === 'ESTADO_SERVICIO_INVALIDO') return { v: await comparativoApi.obtener(servicioId), lectura: true };
      throw e;
    }
  }, [servicioId]);

  const mostrar = useCallback((v: VistaComparativo, lectura: boolean) => {
    setVista(v);
    setSoloLectura(lectura);
    setError(null);
    setCodigoError(null);
    setSinConexion(false);
    setEstado('lista');
  }, []);

  const fallar = useCallback((e: unknown) => {
    setError(e instanceof ErrorComparativoApp ? e.message : MENSAJE_CARGA);
    setCodigoError(e instanceof ErrorComparativoApp ? e.code : null);
    setEstado('error');
  }, []);

  // Carga inicial: el estado ya parte en «cargando», así que aquí solo se escribe estado al RESPONDER.
  useEffect(() => {
    montado.current = true;
    traer()
      .then(({ v, lectura }) => montado.current && mostrar(v, lectura))
      .catch((e: unknown) => montado.current && fallar(e));
    return () => {
      montado.current = false;
    };
  }, [traer, mostrar, fallar]);

  // Consulta periódica mientras el servidor genera el reporte. Se reinicia al cambiar el estado y se detiene al salir de la pantalla.
  const estadoDelReporte = vista?.estado;
  useEffect(() => {
    const primerIntervaloMs = intervaloDeConsultaMs(estadoDelReporte);
    if (primerIntervaloMs === null) return undefined;
    return iniciarConsultaPeriodica<VistaComparativo>({
      consultar: () => comparativoApi.obtener(servicioId),
      intervaloDe: (v) => intervaloDeConsultaMs(v.estado),
      alResponder: (v) => {
        setVista(v);
        setSinConexion(false);
      },
      alFallar: (e) => setSinConexion(e instanceof ErrorComparativoApp ? !e.hayRespuesta : true),
      primerIntervaloMs,
    });
  }, [servicioId, estadoDelReporte]);

  const recargar = useCallback(async () => {
    setEstado('cargando');
    try {
      const { v, lectura } = await traer();
      if (montado.current) mostrar(v, lectura);
    } catch (e) {
      if (montado.current) fallar(e);
    }
  }, [traer, mostrar, fallar]);

  const actualizarVista = useCallback((nueva: VistaComparativo) => setVista(nueva), []);

  return { estado, vista, error, codigoError, sinConexion, soloLectura, recargar, actualizarVista };
}
