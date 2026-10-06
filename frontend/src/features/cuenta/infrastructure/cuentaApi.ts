import { api } from '@/core/api/client';

export interface RespuestaEliminacion {
  estado: 'completada';
  // true: Didit aún no confirmó el borrado de alguna sesión (el servidor lo reintenta).
  diditPendiente: boolean;
}

export interface RespuestaRevocacion {
  estado: 'desactivada';
  // true: Didit aún no confirmó el borrado de alguna sesión (el servidor lo reintenta).
  diditPendiente: boolean;
}

export interface RespuestaReactivacion {
  estado: 'activa';
}

// Las llamadas de cuenta no llevan ningún id de persona: el servidor lo toma del token, así que no hay forma de apuntar a otra cuenta.
export const cuentaApi = {
  // DELETE /cuenta: sin parámetros ni cuerpo.
  eliminar: () => api.delete<RespuestaEliminacion>('/cuenta').then((r) => r.data),

  // Entrega 2: revocar la autorización biométrica (desactiva la cuenta), aceptarla de nuevo y reactivar.
  revocar: () => api.post<RespuestaRevocacion>('/cuenta/biometria/revocar').then((r) => r.data),
  // `version` es la versión del documento que la persona vio; el servidor decide cuál es la vigente.
  reaceptar: (version: string) => api.post<{ ok: true }>('/cuenta/biometria/reaceptar', { version }).then((r) => r.data),
  reactivar: () => api.post<RespuestaReactivacion>('/cuenta/reactivar').then((r) => r.data),
};
