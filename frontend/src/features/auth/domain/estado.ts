import type { AuthUser } from './tipos';

// cargando: arranque · sinConexion: no se pudo validar la sesión por falta de red (design.md §5.2)
// politicasPendientes: debe re-aceptar documentos · sinVerificar: falta verificar su identidad (HU32 §6.2)
export type Estado =
  | 'cargando'
  | 'sinConexion'
  | 'sinSesion'
  | 'eliminacionPendiente'
  | 'cuentaDesactivada'
  | 'sinRol'
  | 'politicasPendientes'
  | 'sinVerificar'
  | 'conSesion';

// En este orden (HU32, design.md §6.2): sin rol → «Completa tu registro» (RF-29); documentos
// pendientes → «Actualizamos nuestras políticas» (RF-12); sin verificar → «Verifica tu identidad»
// (RF-37). El administrador no tiene fila en clientes/conductores ni se verifica con Didit.
export function estadoDe(user: AuthUser): Estado {
  // HU33: una eliminación a medias va antes que todo; el servidor no atiende nada más hasta terminarla (RF-31).
  // Una cuenta desactivada (revocó su autorización biométrica) solo puede reactivarse, eliminarse o cerrar sesión (RF-72, RF-73).
  // Va antes de «sin verificar»: al revocar, la identidad queda sin verificar y no debe mandarla a verificar sin autorizar de nuevo.
  if (user.estadoCuenta === 'eliminando') return 'eliminacionPendiente';
  if (user.estadoCuenta === 'desactivada') return 'cuentaDesactivada';
  if (!user.role) return 'sinRol';
  if (user.politicasPendientes.length > 0) return 'politicasPendientes';
  if (user.role !== 'admin' && user.role !== 'lavadero' && !user.identidadVerificada) return 'sinVerificar';
  return 'conSesion';
}
