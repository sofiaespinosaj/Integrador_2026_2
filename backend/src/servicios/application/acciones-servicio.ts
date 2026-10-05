import { evaluarCancelacion, evaluarEdicion } from '../domain/reglas-acciones.js';
import type { ServicioDetalle, ServicioDetalleGuardado } from '../domain/servicio.js';

export const MSG_SIN_PERFIL = 'No tienes permiso para esta acción';
export const MSG_NO_ENCONTRADO = 'Servicio no encontrado';
export const MSG_SIN_CAMBIOS = 'Indica al menos un dato para modificar';

// Quita el cliente (nunca sale de la API) y agrega las acciones permitidas, calculadas con el reloj del
// servidor. Es el único lugar donde la lista, el detalle, editar y cancelar arman el `ServicioDetalle`.
export function conAcciones(guardado: ServicioDetalleGuardado, ahora: Date): ServicioDetalle {
  const { clienteId: _clienteId, ...detalle } = guardado;
  const edicion = evaluarEdicion(guardado, ahora);
  const cancelacion = evaluarCancelacion(guardado, ahora);
  return {
    ...detalle,
    acciones: {
      puedeEditar: edicion.permitido,
      motivoNoEditar: edicion.motivo,
      puedeCancelar: cancelacion.permitido,
      motivoNoCancelar: cancelacion.motivo,
    },
  };
}
