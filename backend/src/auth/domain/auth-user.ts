import type { EstadoCuentaVisible } from '../../cuenta/domain/estado-cuenta.js';
import type { TipoAceptable } from '../../legal/domain/documento.js';
import type { Rol } from './rol.js';

// Lo que se sabe de la persona por su token. Nada de user_metadata: la persona lo puede editar (S-1, RF-26).
export interface AuthUser {
  id: string;
  email: string;
  // null = cuenta sin rol (p. ej. primer ingreso con Google), RF-33.
  role: Rol | null;
}

// Datos de identidad, leídos de clientes/conductores (las escribe solo el backend, DD-8).
export interface PerfilIdentidad {
  names?: string;
  lastNames?: string;
  documentNumber?: string;
  birthDate?: string;
  bloodType?: string;
  expeditionDate?: string;
  expeditionPlace?: string;
  gender?: string;
  telefono?: string;
  numeroLicencia?: string;
  vencimientoLicencia?: string;
  fotoLicenciaUrl?: string;
  estadoVerificacion?: string;
  estadoDisponibilidad?: string;
}

// Perfil guardado de la persona; null en el gateway si aún no tiene fila en clientes/conductores.
export interface PerfilGuardado extends PerfilIdentidad {
  identidadVerificada: boolean;
}

// Usuario que devuelven la sesión y /me (design.md §5.5).
export interface UsuarioSesion extends AuthUser, PerfilIdentidad {
  // Existe su fila en clientes/conductores.
  profileCompleted: boolean;
  // rostro_verificado en esa fila (Didit).
  identidadVerificada: boolean;
  // Documentos del registro sin la versión vigente aceptada (RF-12).
  politicasPendientes: TipoAceptable[];
  // Estado de la cuenta (HU33): `desactivada` (biometría revocada) o `eliminando` (eliminación a medias) cambian lo que ve la app.
  estadoCuenta: EstadoCuentaVisible;
}

// Tokens del proveedor de autenticación, antes de agregar el perfil.
export interface SesionAuth {
  accessToken: string;
  refreshToken: string;
  // Segundos desde epoch en que vence el access token.
  expiresAt: number;
  user: AuthUser;
}

export interface Sesion extends SesionAuth {
  user: UsuarioSesion;
}
