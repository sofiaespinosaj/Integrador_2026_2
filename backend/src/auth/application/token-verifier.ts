import type { AuthUser } from '../domain/auth-user.js';

// Puerto para verificar el access token emitido por Supabase Auth.
export abstract class TokenVerifier {
  // Lanza un error si el token no es válido (firma, emisor, audiencia, vencimiento).
  abstract verify(token: string): Promise<AuthUser>;
}
