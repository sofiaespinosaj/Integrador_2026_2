import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import { JwksTokenVerifier } from './jwks-token-verifier.js';

const ISSUER = 'https://proyecto.supabase.co/auth/v1';

describe('JwksTokenVerifier', () => {
  let llave: CryptoKey;
  let otraLlave: CryptoKey;
  let verifier: JwksTokenVerifier;

  beforeAll(async () => {
    const par = await generateKeyPair('ES256');
    llave = par.privateKey;
    otraLlave = (await generateKeyPair('ES256')).privateKey;
    const jwk = { ...(await exportJWK(par.publicKey)), kid: 'k1', alg: 'ES256' };
    verifier = new JwksTokenVerifier(createLocalJWKSet({ keys: [jwk] }), ISSUER);
  });

  // Token con la forma de los de Supabase; cada prueba cambia lo que necesita.
  function token(
    claims: Record<string, unknown> = { email: 'a@b.co', role: 'authenticated', app_metadata: { role: 'cliente' } },
    { firma = llave, iss = ISSUER, aud = 'authenticated', exp = '1h' as string | number } = {},
  ) {
    return new SignJWT(claims)
      .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
      .setSubject('user-1')
      .setIssuer(iss)
      .setAudience(aud)
      .setIssuedAt()
      .setExpirationTime(exp)
      .sign(firma);
  }

  it('acepta un token válido y toma el rol de app_metadata.role', async () => {
    await expect(verifier.verify(await token())).resolves.toEqual({
      id: 'user-1',
      email: 'a@b.co',
      role: 'cliente',
      profileCompleted: false,
    });
  });

  it('extrae correctamente todos los campos de perfil desde user_metadata', async () => {
    const t = await token({
      email: 'a@b.co',
      role: 'authenticated',
      app_metadata: { role: 'cliente' },
      user_metadata: {
        profile_completed: true,
        names: 'SOFIA',
        lastNames: 'ESPINOSA',
        documentNumber: '1032456789',
        birthDate: '10-MAY-1995',
        bloodType: 'O+',
        expeditionDate: '02-DIC-2015',
        expeditionPlace: 'BOGOTA D.C.',
        gender: 'F',
      },
    });
    await expect(verifier.verify(t)).resolves.toEqual({
      id: 'user-1',
      email: 'a@b.co',
      role: 'cliente',
      profileCompleted: true,
      names: 'SOFIA',
      lastNames: 'ESPINOSA',
      documentNumber: '1032456789',
      birthDate: '10-MAY-1995',
      bloodType: 'O+',
      expeditionDate: '02-DIC-2015',
      expeditionPlace: 'BOGOTA D.C.',
      gender: 'F',
    });
  });

  it('ignora el claim role de primer nivel (rol de Postgres): sin app_metadata.role → null', async () => {
    const t = await token({ email: 'a@b.co', role: 'authenticated', app_metadata: { provider: 'google' } });
    await expect(verifier.verify(t)).resolves.toMatchObject({ role: null });
  });

  it('un rol desconocido en app_metadata se trata como sin rol', async () => {
    const t = await token({ email: 'a@b.co', app_metadata: { role: 'superadmin' } });
    await expect(verifier.verify(t)).resolves.toMatchObject({ role: null });
  });

  it('rechaza un token firmado con otra llave', async () => {
    await expect(verifier.verify(await token(undefined, { firma: otraLlave }))).rejects.toThrow();
  });

  it('rechaza un token vencido', async () => {
    const vencido = Math.floor(Date.now() / 1000) - 60;
    await expect(verifier.verify(await token(undefined, { exp: vencido }))).rejects.toThrow();
  });

  it('rechaza un token de otro emisor', async () => {
    const t = await token(undefined, { iss: 'https://otro.supabase.co/auth/v1' });
    await expect(verifier.verify(t)).rejects.toThrow();
  });

  it('rechaza un token con otra audiencia', async () => {
    await expect(verifier.verify(await token(undefined, { aud: 'anon' }))).rejects.toThrow();
  });

  it('rechaza un token malformado', async () => {
    await expect(verifier.verify('abc.def.ghi')).rejects.toThrow();
  });
});
