import { jwtVerify, type JWTVerifyGetKey } from 'jose';
import { TokenVerifier } from '../application/token-verifier.js';
import type { AuthUser } from '../domain/auth-user.js';
import { ROLES, type Rol } from '../domain/rol.js';

// Verifica localmente el JWT de Supabase con sus llaves públicas (D-1).
// `jwks` es createRemoteJWKSet(...) en producción y createLocalJWKSet(...) en pruebas.
export class JwksTokenVerifier extends TokenVerifier {
  constructor(
    private readonly jwks: JWTVerifyGetKey,
    private readonly issuer: string,
  ) {
    super();
  }

  async verify(token: string): Promise<AuthUser> {
    const { payload } = await jwtVerify(token, this.jwks, {
      issuer: this.issuer,
      audience: 'authenticated',
      algorithms: ['ES256'],
    });
    if (typeof payload.sub !== 'string') throw new Error('Token sin sub');

    // El rol de negocio está en app_metadata.role; el claim `role` de primer nivel
    // es el rol de Postgres (`authenticated`) y no se usa (D-2).
    const appMetadata = payload.app_metadata as { role?: unknown } | undefined;
    const role = ROLES.includes(appMetadata?.role as Rol) ? (appMetadata?.role as Rol) : null;

    // user_metadata no se lee: la persona lo puede editar con la clave pública (S-1, RF-26).
    return {
      id: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      role,
    };
  }
}
