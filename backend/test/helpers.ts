import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import { AppModule } from '../src/app.module.js';
import { AuthGateway } from '../src/auth/application/auth.gateway.js';
import { TokenVerifier } from '../src/auth/application/token-verifier.js';
import type { SesionAuth } from '../src/auth/domain/auth-user.js';
import type { Rol } from '../src/auth/domain/rol.js';
import { JwksTokenVerifier } from '../src/auth/infrastructure/jwks-token-verifier.js';
import { AceptacionesRepository } from '../src/legal/application/aceptaciones.repository.js';
import { DocumentosRepository } from '../src/legal/application/documentos.repository.js';
import { CuentaRepository } from '../src/cuenta/application/cuenta.repository.js';
import { EstadoCuentaRepository } from '../src/cuenta/application/estado-cuenta.repository.js';
import { PurgarEliminadasService } from '../src/cuenta/application/purgar-eliminadas.service.js';
import { ReintentarDiditService } from '../src/cuenta/application/reintentar-didit.service.js';
import { RetencionBiometricosService } from '../src/retencion/application/retencion-biometricos.service.js';
import type { Aceptacion, Documento, DocumentoConContenido, TipoDocumento } from '../src/legal/domain/documento.js';

export const ISSUER = 'https://e2e.supabase.test/auth/v1';

// Lo que devuelve el gateway (sin perfil); la API agrega el perfil desde las tablas.
export const SESION: SesionAuth = {
  accessToken: 'access-e2e',
  refreshToken: 'refresh-e2e',
  expiresAt: 1_900_000_000,
  user: { id: 'user-1', email: 'a@b.co', role: 'cliente' },
};

export function gatewayFalso() {
  return {
    createUser: vi.fn().mockResolvedValue({ id: 'user-1' }),
    deleteUser: vi.fn().mockResolvedValue(undefined),
    signIn: vi.fn().mockResolvedValue(SESION),
    refresh: vi.fn().mockResolvedValue(SESION),
    signOut: vi.fn().mockResolvedValue(undefined),
    getUserRole: vi.fn().mockResolvedValue(null),
    setUserRole: vi.fn().mockResolvedValue(undefined),
    getPerfil: vi.fn().mockResolvedValue(null),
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

export const SERVICIO: DocumentoConContenido = {
  tipo: 'servicio',
  slug: 'politica-servicio-cancelacion',
  titulo: 'Política de servicio y cancelación',
  version: '1.0',
  vigenteDesde: '2026-10-01',
  contenido: '# Política de servicio y cancelación',
};

const doc = (tipo: TipoDocumento, slug: string, version: string): Documento => ({
  tipo,
  slug,
  titulo: slug,
  version,
  vigenteDesde: '2026-10-01',
});

// Versiones vigentes de las pruebas (sin biometria, para probar el 404 de «sin versión vigente»).
export const VIGENTES: Documento[] = [
  doc('terminos', 'terminos-clientes', '2.0'),
  doc('terminos_conductor', 'terminos-conductores', '1.0'),
  doc('privacidad', 'politica-tratamiento-datos', '2.0'),
  doc('antecedentes', 'autorizacion-antecedentes-conductores', '1.0'),
  { tipo: SERVICIO.tipo, slug: SERVICIO.slug, titulo: SERVICIO.titulo, version: SERVICIO.version, vigenteDesde: SERVICIO.vigenteDesde },
];

// Repositorios del módulo legal (HU32) en memoria, para no llegar a Supabase.
// Las aceptaciones se guardan por usuario, sin duplicar (tipo, versión).
export function reposLegalFalsos(iniciales: Record<string, Aceptacion[]> = {}) {
  const filas = new Map<string, Aceptacion[]>(Object.entries(iniciales));
  const documentos = {
    vigentes: vi.fn(async () => VIGENTES),
    vigentePorSlug: vi.fn(async (slug: string) => (slug === SERVICIO.slug ? SERVICIO : null)),
    vigentePorTipo: vi.fn(async (tipo: TipoDocumento) => VIGENTES.find((d) => d.tipo === tipo) ?? null),
  };
  const aceptaciones = {
    deUsuario: vi.fn(async (userId: string) => filas.get(userId) ?? []),
    registrar: vi.fn(async (_token: string, userId: string, tipo: Aceptacion['tipo'], version: string) => {
      const delUsuario = filas.get(userId) ?? [];
      let fila = delUsuario.find((a) => a.tipo === tipo && a.version === version);
      if (!fila) {
        fila = { tipo, version, aceptadoAt: '2026-10-01T15:04:05.000Z' };
        filas.set(userId, [...delUsuario, fila]);
      }
      return fila;
    }),
  };
  return { documentos, aceptaciones, filas };
}
export type ReposLegalFalsos = ReturnType<typeof reposLegalFalsos>;

// Todas las versiones vigentes aceptadas: la persona no tiene nada pendiente de re-aceptar.
export const ACEPTO_TODO: Aceptacion[] = VIGENTES.map((d) => ({
  tipo: d.tipo as Aceptacion['tipo'],
  version: d.version,
  aceptadoAt: '2026-10-01T00:00:00.000Z',
}));

// Estado de la cuenta (HU33): por omisión sin fila, es decir, cuenta activa.
export const estadoCuentaVacio = () => ({ estadoDe: vi.fn().mockResolvedValue(null) });

// CuentaRepository de HU33 sin comportamiento: cada prueba de la HU33 pasa el suyo.
export const cuentaRepoFalso = (): Record<string, unknown> => ({
  iniciarEliminacion: vi.fn().mockResolvedValue(undefined),
  sesionesPendientes: vi.fn().mockResolvedValue([]),
  confirmarSesionDidit: vi.fn().mockResolvedValue(undefined),
  falloDidit: vi.fn().mockResolvedValue(undefined),
  anonimizar: vi.fn().mockResolvedValue(undefined),
  cerrarEliminacion: vi.fn().mockResolvedValue(undefined),
  marcarFallida: vi.fn().mockResolvedValue(undefined),
  diditPendiente: vi.fn().mockResolvedValue(false),
  revocarBiometria: vi.fn().mockResolvedValue(undefined),
  registrarReaceptacion: vi.fn().mockResolvedValue(true),
  reactivarCuenta: vi.fn().mockResolvedValue(undefined),
  solicitudesConDiditPendiente: vi.fn().mockResolvedValue([]),
  purgarEliminadas: vi.fn().mockResolvedValue(0),
  listarSolicitudes: vi.fn().mockResolvedValue([]),
});

// AppModule real (pipes, filtro, guards, throttler) con el gateway y el verificador sustituidos.
export async function crearApp(
  gateway: GatewayFalso,
  jwks: ReturnType<typeof createLocalJWKSet>,
  legal: ReposLegalFalsos = reposLegalFalsos(),
  // Para que cada prueba sustituya proveedores propios (por ejemplo, los de HU05).
  sobrescribir: (builder: TestingModuleBuilder) => TestingModuleBuilder = (builder) => builder,
  // Por omisión, ninguna cuenta tiene fila en estado_cuenta (= activa) y no hay solicitudes (HU33).
  estadoCuentaFalso: { estadoDe: ReturnType<typeof vi.fn> } = estadoCuentaVacio(),
  cuentaFalsa: Record<string, unknown> = cuentaRepoFalso(),
) {
  const base = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AuthGateway)
    .useValue(gateway)
    .overrideProvider(TokenVerifier)
    .useValue(new JwksTokenVerifier(jwks, ISSUER))
    .overrideProvider(DocumentosRepository)
    .useValue(legal.documentos)
    .overrideProvider(AceptacionesRepository)
    .useValue(legal.aceptaciones)
    // La retención corre al arrancar; en las pruebas e2e no hay Supabase real.
    .overrideProvider(RetencionBiometricosService)
    .useValue({ ejecutar: vi.fn().mockResolvedValue({ procesadas: 0, completas: 0, conError: 0 }) })
    // HU33: sin fila = cuenta activa; el mantenimiento de la cuenta (reintento de Didit y purga) corre al arrancar.
    .overrideProvider(EstadoCuentaRepository)
    .useValue(estadoCuentaFalso)
    .overrideProvider(CuentaRepository)
    .useValue(cuentaFalsa)
    .overrideProvider(ReintentarDiditService)
    .useValue({ ejecutar: vi.fn().mockResolvedValue({ solicitudes: 0, confirmadas: 0, conError: 0 }) })
    .overrideProvider(PurgarEliminadasService)
    .useValue({ ejecutar: vi.fn().mockResolvedValue({ purgadas: 0 }) });
  const moduleRef = await sobrescribir(base).compile();
  const app: INestApplication = moduleRef.createNestApplication({ logger: false });
  await app.init();
  return app;
}
