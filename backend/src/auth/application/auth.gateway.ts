import type { AuthUser, Sesion } from '../domain/auth-user.js';
import type { Rol, RolRegistrable } from '../domain/rol.js';

export interface PerfilUsuario {
  names: string;
  lastNames: string;
  documentNumber: string;
  birthDate?: string;
  bloodType?: string;
  expeditionDate?: string;
  expeditionPlace?: string;
  gender?: string;
}

// Puerto hacia el proveedor de autenticación (Supabase Auth).
// Los errores del proveedor se traducen a excepciones HTTP con mensajes en español (design.md §4.3).
export abstract class AuthGateway {
  // Crea el usuario ya confirmado y con el rol en app_metadata (D-3).
  abstract createUser(email: string, password: string, rol: RolRegistrable): Promise<{ id: string }>;
  abstract deleteUser(userId: string): Promise<void>;
  abstract signIn(email: string, password: string): Promise<Sesion>;
  abstract refresh(refreshToken: string): Promise<Sesion>;
  // Revoca el refresh token de la sesión a la que pertenece el access token.
  abstract signOut(accessToken: string): Promise<void>;
  // Inserta términos y privacidad v1.0 con el token del propio usuario, pasando por RLS (D-4).
  // Idempotente: si ya existen, no hace nada (permite reintentar complete-registration, D-6).
  abstract insertAceptaciones(accessToken: string, userId: string): Promise<void>;
  // Rol actual en Supabase (no el del token, que puede estar desactualizado).
  abstract getUserRole(userId: string): Promise<Rol | null>;
  abstract setUserRole(userId: string, rol: RolRegistrable): Promise<void>;
  abstract updateUserProfile(user: AuthUser, perfil: PerfilUsuario): Promise<void>;
}

