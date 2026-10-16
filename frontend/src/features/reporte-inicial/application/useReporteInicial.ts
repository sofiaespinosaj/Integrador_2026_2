import { useCallback, useEffect, useRef, useState } from 'react';
import { intervaloDeConsultaMs } from '../domain/acciones';
import { ErrorReporteApp, mensajeParaCodigo } from '../domain/errores';
import { esVistaDisponible, type VistaReporte } from '../domain/tipos';
import { reporteApi } from '../infrastructure/reporteApi';
import { iniciarConsultaPeriodica } from './consultaPeriodica';

// HU15 · T33 · RH15-04, RH15-63, RH15-65, RH15-67 — Carga el reporte de un servicio para el CONDUCTOR: lo crea o lo retoma (idempotente) y, mientras el
// servidor lo genera, vuelve a preguntar cada 3 s (con temporizadores, nunca con el reloj del teléfono). Si el servicio ya no está en inspección
// inicial (409), solo LEE el reporte (modo consulta), como la inspección de la HU13. Un fallo de red durante la consulta no borra lo que ya se ve:
// se marca «sin conexión» y se sigue intentando.
export type EstadoCarga = 'cargando' | 'lista' | 'error';

export interface ReporteCargado {
  estado: EstadoCarga;
  vista: VistaReporte | null;
  // Mensaje en español cuando estado = 'error'.
  error: string | null;
  // true cuando la última consulta no llegó al servidor (se sigue intentando).
  sinConexion: boolean;
  // true si solo se puede consultar (el servicio ya no está en inspección inicial).
  soloLectura: boolean;
  recargar: () => Promise<void>;
  // Reemplaza la vista sin ir a la red (por ejemplo, tras confirmar o enviar).
  actualizarVista: (vista: VistaReporte) => void;
}

const MENSAJE_CARGA = 'No pudimos cargar el reporte. Intenta de nuevo.';

export function useReporteInicial(servicioId: string): ReporteCargado {
  const [estado, setEstado] = useState<EstadoCarga>('cargando');
  const [vista, setVista] = useState<VistaReporte | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sinConexion, setSinConexion] = useState(false);
  const [soloLectura, setSoloLectura] = useState(false);
  const montado = useRef(true);

  // Crea o retoma; si el servicio ya no está en inspección inicial (409) solo lee.
  const traer = useCallback(async (): Promise<{ v: VistaReporte; lectura: boolean }> => {
    try {
      return { v: (await reporteApi.crear(servicioId)).vista, lectura: false };
    } catch (e) {
      if (e instanceof ErrorReporteApp && e.code === 'ESTADO_SERVICIO_INVALIDO') return { v: await leer(servicioId), lectura: true };
      throw e;
    }
  }, [servicioId]);

  const mostrar = useCallback((v: VistaReporte, lectura: boolean) => {
    setVista(v);
    setSoloLectura(lectura);
    setError(null);
    setSinConexion(false);
    setEstado('lista');
  }, []);

  const fallar = useCallback((e: unknown) => {
    setError(e instanceof ErrorReporteApp ? e.message : MENSAJE_CARGA);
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
    return iniciarConsultaPeriodica<VistaReporte>({
      consultar: () => leer(servicioId),
      intervaloDe: (v) => intervaloDeConsultaMs(v.estado),
      alResponder: (v) => {
        setVista(v);
        setSinConexion(false);
      },
      alFallar: (e) => setSinConexion(e instanceof ErrorReporteApp ? !e.hayRespuesta : true),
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

  const actualizarVista = useCallback((nueva: VistaReporte) => setVista(nueva), []);

  return { estado, vista, error, sinConexion, soloLectura, recargar, actualizarVista };
}

// Lee el reporte VIGENTE. Al conductor «sin reporte» le llega como 404; una vista «no disponible» aquí no tiene sentido y se trata igual.
async function leer(servicioId: string): Promise<VistaReporte> {
  const r = await reporteApi.obtener(servicioId);
  if (!esVistaDisponible(r)) throw new ErrorReporteApp(mensajeParaCodigo('REPORTE_NO_ENCONTRADO'), 'REPORTE_NO_ENCONTRADO', 404, true);
  return r;
}
