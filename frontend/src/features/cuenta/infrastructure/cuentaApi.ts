import { api } from '@/core/api/client';

export interface RespuestaEliminacion {
  estado: 'completada';
  // true: Didit aún no confirmó el borrado de alguna sesión (el servidor lo reintenta).
  diditPendiente: boolean;
}

// DELETE /cuenta: sin parámetros ni cuerpo. El servidor toma el id del token; no hay forma de apuntar a otra cuenta.
export const cuentaApi = {
  eliminar: () => api.delete<RespuestaEliminacion>('/cuenta').then((r) => r.data),
};
