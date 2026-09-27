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
}

export interface Sesion {
  accessToken: string;
  refreshToken: string;
  // Segundos desde epoch en que vence el access token.
  expiresAt: number;
  user: AuthUser;
}
