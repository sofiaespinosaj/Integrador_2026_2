import type { TipoAceptable } from '../../legal/domain/documento.js';
import type { Rol } from './rol.js';

export interface AuthUser {
  id: string;
  email: string;
  // null = cuenta sin rol (p. ej. primer ingreso con Google), RF-33.
  role: Rol | null;
  profileCompleted: boolean;
  names?: string;
  lastNames?: string;
  documentNumber?: string;
  birthDate?: string;
  bloodType?: string;
  expeditionDate?: string;
  expeditionPlace?: string;
  gender?: string;
  // Documentos del registro sin la versión vigente aceptada (HU32, RF-12). Solo en la sesión y en /me.
  politicasPendientes?: TipoAceptable[];
}

export interface Sesion {
  accessToken: string;
  refreshToken: string;
  // Segundos desde epoch en que vence el access token.
  expiresAt: number;
  user: AuthUser;
}
