import type { AuthUser } from './tipos';

// cargando: arranque · sinConexion: no se pudo validar la sesión por falta de red (design.md §5.2)
// politicasPendientes: debe re-aceptar documentos · sinVerificar: falta verificar su identidad (HU32 §6.2)
export type Estado =
  | 'cargando'
  | 'sinConexion'
  | 'sinSesion'
  | 'sinRol'
  | 'politicasPendientes'
  | 'sinVerificar'
  | 'conSesion';

// En este orden (HU32, design.md §6.2): sin rol → «Completa tu registro» (RF-29); documentos
// pendientes → «Actualizamos nuestras políticas» (RF-12); sin verificar → «Verifica tu identidad»
// (RF-37). El administrador no tiene fila en clientes/conductores ni se verifica con Didit.
export function estadoDe(user: AuthUser): Estado {
  if (!user.role) return 'sinRol';
  if (user.politicasPendientes.length > 0) return 'politicasPendientes';
  if (user.role !== 'admin' && !user.identidadVerificada) return 'sinVerificar';
  return 'conSesion';
}
