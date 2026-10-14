import { clasificarError, type ErrorEliminacion } from '../domain/cuenta';

export type FaseAccion<T> =
  | { fase: 'reposo' }
  | { fase: 'enviando' }
  | { fase: 'completada'; resultado: T }
  | { fase: 'error'; error: ErrorEliminacion };

// Una acción de la cuenta (revocar, aceptar de nuevo, reactivar) sin React, para probarla sin librería de componentes: una sola
// llamada a la vez (un segundo toque mientras hay una en curso no envía nada) y los errores clasificados por su `code`. Después
// de un error se puede volver a llamar.
export function crearEjecutorAccion<T>(
  accion: () => Promise<T>,
  alCambiar: (fase: FaseAccion<T>) => void,
  mensajeDe: (error: unknown) => string,
) {
  let enCurso = false;

  return async function ejecutar(): Promise<FaseAccion<T>> {
    if (enCurso) return { fase: 'enviando' };
    enCurso = true;
    alCambiar({ fase: 'enviando' });

    let resultado: FaseAccion<T>;
    try {
      resultado = { fase: 'completada', resultado: await accion() };
    } catch (error) {
      resultado = { fase: 'error', error: clasificarError(error, mensajeDe) };
    } finally {
      enCurso = false;
    }
    alCambiar(resultado);
    return resultado;
  };
}
