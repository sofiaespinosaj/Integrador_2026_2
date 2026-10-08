import type { Conexion } from '../domain/tipos';
import type { CanalServicio, EstadoCanal, FabricaCanal } from '../infrastructure/canalServicio';

// Qué necesita el control del exterior (todo inyectable, para probarlo con un canal simulado y temporizadores falsos).
export interface DependenciasEnVivo {
  servicioId: string;
  // Relee la trazabilidad por la API. El contenido de un evento en vivo NUNCA se usa: solo dispara esto.
  recargar: () => void | Promise<void>;
  fabrica: FabricaCanal;
  intervaloRespaldoMs: number;
  alCambiarConexion: (conexion: Conexion) => void;
  // 'active' = primer plano; cualquier otro valor = segundo plano o transición.
  estadoApp: () => string;
  escucharEstadoApp: (callback: (estado: string) => void) => () => void;
  escucharRenovacionSesion: (callback: (accessToken: string) => void) => () => void;
}

// Reglas de design.md §5.4, sin React:
// - al suscribirse (primera vez o reconexión) se relee, para no perder lo ocurrido mientras no había canal;
// - si el canal se cae, `conexion = 'respaldo'` y se relee cada `intervaloRespaldoMs` (recreando el canal);
// - en segundo plano se cierra todo (canal y temporizador); al volver al primer plano se relee y se reabre;
// - detener() no deja canal, temporizador ni oyentes.
export function crearControlEnVivo(deps: DependenciasEnVivo) {
  let activo = false;
  let generacion = 0; // invalida lo que llegue de un canal viejo
  let canal: CanalServicio | null = null;
  let temporizador: ReturnType<typeof setInterval> | null = null;
  let conexion: Conexion | null = null;
  const quitar: (() => void)[] = [];

  const fijarConexion = (nueva: Conexion) => {
    if (conexion === nueva) return;
    conexion = nueva;
    deps.alCambiarConexion(nueva);
  };

  const pedirRecarga = () => {
    // Una falla de la relectura queda en el estado de la trazabilidad; aquí no debe tumbar nada.
    void Promise.resolve(deps.recargar()).catch(() => undefined);
  };

  const cerrarCanal = () => {
    generacion++;
    const viejo = canal;
    canal = null;
    viejo?.cerrar();
  };

  const detenerRespaldo = () => {
    if (temporizador) clearInterval(temporizador);
    temporizador = null;
  };

  const arrancarRespaldo = () => {
    if (temporizador) return;
    temporizador = setInterval(() => {
      pedirRecarga();
      // El canal está caído: se recrea en cada tick hasta que vuelva a SUBSCRIBED.
      abrirCanal();
    }, deps.intervaloRespaldoMs);
  };

  const alEstadoCanal = (propia: number, estado: EstadoCanal) => {
    if (!activo || propia !== generacion) return;
    if (estado === 'SUBSCRIBED') {
      fijarConexion('en_vivo');
      detenerRespaldo();
      pedirRecarga();
    } else {
      fijarConexion('respaldo');
      arrancarRespaldo();
    }
  };

  const abrirCanal = () => {
    cerrarCanal();
    const propia = generacion;
    deps
      .fabrica(deps.servicioId, {
        onCambio: () => {
          if (activo && propia === generacion) pedirRecarga();
        },
        onEstado: (estado) => alEstadoCanal(propia, estado),
      })
      .then((nuevo) => {
        // Se detuvo, pasó a segundo plano o se abrió otro canal mientras este se creaba: se descarta.
        if (!activo || propia !== generacion) nuevo.cerrar();
        else canal = nuevo;
      })
      .catch(() => alEstadoCanal(propia, 'CHANNEL_ERROR'));
  };

  const alEstadoApp = (estado: string) => {
    if (!activo) return;
    if (estado === 'active') {
      fijarConexion('conectando');
      pedirRecarga();
      abrirCanal();
    } else {
      cerrarCanal();
      detenerRespaldo();
    }
  };

  return {
    iniciar() {
      if (activo) return;
      activo = true;
      fijarConexion('conectando');
      quitar.push(deps.escucharEstadoApp(alEstadoApp));
      quitar.push(deps.escucharRenovacionSesion((token) => canal?.renovarToken(token)));
      if (deps.estadoApp() === 'active') abrirCanal();
    },
    detener() {
      if (!activo) return;
      activo = false;
      cerrarCanal();
      detenerRespaldo();
      for (const f of quitar.splice(0)) f();
      conexion = null;
    },
  };
}
