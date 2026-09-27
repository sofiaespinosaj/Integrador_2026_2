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
    const userMetadata = payload.user_metadata as
      | {
          profile_completed?: unknown;
          names?: unknown;
          lastNames?: unknown;
          documentNumber?: unknown;
          birthDate?: unknown;
          bloodType?: unknown;
          expeditionDate?: unknown;
          expeditionPlace?: unknown;
          gender?: unknown;
        }
      | undefined;

    return {
      id: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      role,
      profileCompleted: Boolean(userMetadata?.profile_completed),
      names: typeof userMetadata?.names === 'string' ? userMetadata.names : undefined,
      lastNames: typeof userMetadata?.lastNames === 'string' ? userMetadata.lastNames : undefined,
      documentNumber: typeof userMetadata?.documentNumber === 'string' ? userMetadata.documentNumber : undefined,
      birthDate: typeof userMetadata?.birthDate === 'string' ? userMetadata.birthDate : undefined,
      bloodType: typeof userMetadata?.bloodType === 'string' ? userMetadata.bloodType : undefined,
      expeditionDate: typeof userMetadata?.expeditionDate === 'string' ? userMetadata.expeditionDate : undefined,
      expeditionPlace: typeof userMetadata?.expeditionPlace === 'string' ? userMetadata.expeditionPlace : undefined,
      gender: typeof userMetadata?.gender === 'string' ? userMetadata.gender : undefined,
    };
  }
}
