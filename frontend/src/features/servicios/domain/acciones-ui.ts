import type { Acciones, ServicioDetalle } from './detalle';
import { esEstadoActivo } from './estados';

// Qué muestran el detalle y la lista según lo que decidió el BACKEND (`acciones`). Nada aquí usa el reloj del
// teléfono: si el motivo viene, se muestra tal cual.

const MSG_NO_CANCELABLE = 'Este servicio ya no se puede cancelar';

export interface BotonesDetalle {
  // «Editar reserva» solo si el backend lo permite.
  mostrarEditar: boolean;
  // Si no se puede editar y el servicio sigue activo, el motivo del backend como nota.
  notaNoEditable: string | null;
  // «Cancelar servicio» se ve mientras el servicio esté activo; si no se puede, al tocarlo sale la alerta.
  mostrarCancelar: boolean;
}

export function botonesDetalle(servicio: Pick<ServicioDetalle, 'estado' | 'acciones'>): BotonesDetalle {
  const activo = esEstadoActivo(servicio.estado);
  const { puedeEditar, motivoNoEditar } = servicio.acciones;
  return {
    mostrarEditar: puedeEditar,
    notaNoEditable: !puedeEditar && activo ? motivoNoEditar : null,
    mostrarCancelar: activo,
  };
}

// Motivo para la alerta cuando NO se puede cancelar, o null si se puede. Desde la HU29 depende solo del ESTADO del servicio
// (el plazo de 2 h ya no bloquea: cobra o no, y eso lo muestra la hoja de confirmación). Cuando se puede, la pantalla abre
// la hoja con el tiempo que falta y el costo antes de enviar.
export function motivoSiNoPuedeCancelar(acciones: Acciones): string | null {
  if (acciones.puedeCancelar) return null;
  return acciones.motivoNoCancelar ?? MSG_NO_CANCELABLE;
}

export type ClaseErrorAccion = 'noEncontrado' | 'conflicto' | 'otro';

// El 404 es igual para un servicio ajeno y uno inexistente; el 409 significa que el estado o el plazo
// cambiaron mientras tanto (hay que recargar y mostrar el motivo actual, sin reintentar en silencio).
export function clasificarErrorAccion(estadoHttp: number | null): ClaseErrorAccion {
  if (estadoHttp === 404) return 'noEncontrado';
  if (estadoHttp === 409) return 'conflicto';
  return 'otro';
}
