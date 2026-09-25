import type { Sesion } from '../domain/auth-user.js';
import type { RolRegistrable } from '../domain/rol.js';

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
  abstract insertAceptaciones(accessToken: string, userId: string): Promise<void>;
}
