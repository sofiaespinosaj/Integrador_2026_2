import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import { AppModule } from '../src/app.module.js';
import { AuthGateway } from '../src/auth/application/auth.gateway.js';
import { TokenVerifier } from '../src/auth/application/token-verifier.js';
import type { Sesion } from '../src/auth/domain/auth-user.js';
import type { Rol } from '../src/auth/domain/rol.js';
import { JwksTokenVerifier } from '../src/auth/infrastructure/jwks-token-verifier.js';
import { AceptacionesRepository } from '../src/legal/application/aceptaciones.repository.js';
import { DocumentosRepository } from '../src/legal/application/documentos.repository.js';

export const ISSUER = 'https://e2e.supabase.test/auth/v1';

export const SESION: Sesion = {
  accessToken: 'access-e2e',
  refreshToken: 'refresh-e2e',
  expiresAt: 1_900_000_000,
  user: { profileCompleted: false, id: 'user-1', email: 'a@b.co', role: 'cliente' },
};

export function gatewayFalso() {
  return {
    createUser: vi.fn().mockResolvedValue({ id: 'user-1' }),
    deleteUser: vi.fn().mockResolvedValue(undefined),
    signIn: vi.fn().mockResolvedValue(SESION),
    refresh: vi.fn().mockResolvedValue(SESION),
    signOut: vi.fn().mockResolvedValue(undefined),
    insertAceptaciones: vi.fn().mockResolvedValue(undefined),
    getUserRole: vi.fn().mockResolvedValue(null),
    setUserRole: vi.fn().mockResolvedValue(undefined),
  };
}
export type GatewayFalso = ReturnType<typeof gatewayFalso>;

// Par de llaves ES256 propio de las pruebas; el JWKS local reemplaza al de Supabase.
export async function crearLlaves() {
  const par = await generateKeyPair('ES256');
  const jwk = { ...(await exportJWK(par.publicKey)), kid: 'e2e', alg: 'ES256' };
  return { privateKey: par.privateKey, jwks: createLocalJWKSet({ keys: [jwk] }) };
}

// Access token con la forma de los de Supabase. role = null → cuenta sin rol.
export function emitirToken(llave: CryptoKey, role: Rol | null, sub = 'user-1') {
  return new SignJWT({
    email: `${sub}@e2e.test`,
    role: 'authenticated',
    app_metadata: role ? { provider: 'email', role } : { provider: 'google' },
  })
    .setProtectedHeader({ alg: 'ES256', kid: 'e2e' })
    .setSubject(sub)
    .setIssuer(ISSUER)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(llave);
}

// Repositorios del módulo legal (HU32) sustituidos, para no llegar a Supabase.
export interface ReposLegalFalsos {
  documentos: Partial<Record<keyof DocumentosRepository, unknown>>;
  aceptaciones: Partial<Record<keyof AceptacionesRepository, unknown>>;
}

// AppModule real (pipes, filtro, guards, throttler) con el gateway y el verificador sustituidos.
export async function crearApp(
  gateway: GatewayFalso,
  jwks: ReturnType<typeof createLocalJWKSet>,
  legal?: ReposLegalFalsos,
) {
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AuthGateway)
    .useValue(gateway)
    .overrideProvider(TokenVerifier)
    .useValue(new JwksTokenVerifier(jwks, ISSUER));
  if (legal) {
    builder = builder
      .overrideProvider(DocumentosRepository)
      .useValue(legal.documentos)
      .overrideProvider(AceptacionesRepository)
      .useValue(legal.aceptaciones);
  }
  const moduleRef = await builder.compile();
  const app: INestApplication = moduleRef.createNestApplication({ logger: false });
  await app.init();
  return app;
}
