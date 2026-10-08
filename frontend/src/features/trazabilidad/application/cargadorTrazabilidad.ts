import { crearAplicadorOrdenado } from '../domain/aplicadorOrdenado';
import type { Trazabilidad } from '../domain/tipos';

export interface EstadoTrazabilidad {
  // Mientras no hay ningún dato, `cargando` es true hasta la primera respuesta o error.
  cargando: boolean;
  datos: Trazabilidad | null;
  // Error de la última lectura aplicada. Con `datos` presentes, la pantalla los conserva (recarga fallida).
  error: unknown;
}

export const estadoInicial: EstadoTrazabilidad = { cargando: true, datos: null, error: null };

// Carga de la trazabilidad sin React (se prueba sola; `useTrazabilidad` solo la conecta a un estado). Solo cuenta la
// lectura más nueva: una respuesta o un error de una lectura anterior que llega tarde se descarta.
export function crearCargadorTrazabilidad(
  obtener: () => Promise<Trazabilidad>,
  alCambiar: (estado: EstadoTrazabilidad) => void,
) {
  const aplicador = crearAplicadorOrdenado();
  let estado = estadoInicial;
  const emitir = (cambio: Partial<EstadoTrazabilidad>) => {
    estado = { ...estado, ...cambio };
    alCambiar(estado);
  };

  return {
    // Resuelve siempre (los errores quedan en el estado), para poder esperarla junto con el detalle.
    async recargar(): Promise<void> {
      const secuencia = aplicador.siguiente();
      try {
        const datos = await obtener();
        if (aplicador.aplicar(secuencia, datos.generadoAt)) emitir({ cargando: false, datos, error: null });
      } catch (error) {
        if (!aplicador.esAntigua(secuencia)) emitir({ cargando: false, error });
      }
    },
    // Al cambiar de servicio se parte de cero (no se mezclan hitos de uno con los de otro).
    reiniciar(): void {
      estado = estadoInicial;
      alCambiar(estado);
    },
  };
}
