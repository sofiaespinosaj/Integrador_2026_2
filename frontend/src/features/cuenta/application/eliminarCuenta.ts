import { clasificarError, type ErrorEliminacion } from '../domain/cuenta';

export type FaseEliminacion =
  | { fase: 'reposo' }
  | { fase: 'enviando' }
  | { fase: 'completada'; diditPendiente: boolean }
  | { fase: 'error'; error: ErrorEliminacion };

export interface ApiEliminacion {
  eliminar(): Promise<{ estado: 'completada'; diditPendiente?: boolean }>;
}

// Lógica de la eliminación sin React (así se prueba sin librería de componentes): una sola llamada a la vez. Un segundo
// toque mientras hay una en curso no envía nada (RF-04); tras un error se puede volver a llamar (la misma llamada continúa).
export function crearEjecutorEliminacion(
  api: ApiEliminacion,
  alCambiar: (fase: FaseEliminacion) => void,
  mensajeDe: (error: unknown) => string,
) {
  let enCurso = false;

  return async function ejecutar(): Promise<FaseEliminacion> {
    if (enCurso) return { fase: 'enviando' };
    enCurso = true;
    alCambiar({ fase: 'enviando' });

    let resultado: FaseEliminacion;
    try {
      const respuesta = await api.eliminar();
      // Si el servidor no dice que Didit confirmó, se asume pendiente: nunca se afirma un borrado sin confirmar.
      resultado = { fase: 'completada', diditPendiente: respuesta.diditPendiente !== false };
    } catch (error) {
      resultado = { fase: 'error', error: clasificarError(error, mensajeDe) };
    } finally {
      enCurso = false;
    }
    alCambiar(resultado);
    return resultado;
  };
}
