import {
  ConflictException,
  type INestApplication,
  UnauthorizedException,
} from '@nestjs/common';
import { SignJWT, type CryptoKey } from 'jose';
import request from 'supertest';
import {
  ACEPTO_TODO,
  crearApp,
  crearLlaves,
  emitirToken,
  gatewayFalso,
  ISSUER,
  reposLegalFalsos,
  SESION,
  type GatewayFalso,
  type ReposLegalFalsos,
} from './helpers.js';

const SESION_AL_DIA = { ...SESION, user: { ...SESION.user, profileCompleted: false, identidadVerificada: false, politicasPendientes: [], estadoCuenta: 'activa' } };

const REGISTRO = {
  email: 'Nuevo@Correo.co ',
  password: 'Lavado2026',
  rol: 'cliente',
  aceptaciones: ['terminos', 'privacidad'],
};

describe('HU01 auth (e2e)', () => {
  let llave: CryptoKey;
  let jwks: Awaited<ReturnType<typeof crearLlaves>>['jwks'];
  let gateway: GatewayFalso;
  let legal: ReposLegalFalsos;
  let app: INestApplication;

  beforeAll(async () => {
    ({ privateKey: llave, jwks } = await crearLlaves());
  });

  // App nueva en cada prueba: el contador del rate limit vive en memoria.
  beforeEach(async () => {
    gateway = gatewayFalso();
    // user-1 ya aceptó todo, para que PoliticasGuard no interfiera con las pruebas de HU01.
    legal = reposLegalFalsos({ 'user-1': ACEPTO_TODO });
    app = await crearApp(gateway, jwks, legal);
  });
  afterEach(() => app.close());

  const http = () => request(app.getHttpServer());
  const bearer = async (role: Parameters<typeof emitirToken>[1]) =>
    `Bearer ${await emitirToken(llave, role)}`;

  describe('POST /auth/register', () => {
    it('201: normaliza el correo, crea la cuenta y devuelve la sesión', async () => {
      const res = await http().post('/auth/register').send(REGISTRO).expect(201);
      expect(res.body).toEqual(SESION_AL_DIA);
      expect(gateway.createUser).toHaveBeenCalledWith('nuevo@correo.co', 'Lavado2026', 'cliente');
      expect(legal.aceptaciones.registrar.mock.calls).toEqual([
        [SESION.accessToken, 'user-1', 'terminos', '2.0'],
        [SESION.accessToken, 'user-1', 'privacidad', '2.0'],
      ]);
    });

    it.each([
      ['sin términos', { aceptaciones: ['privacidad'] }, 'Debes aceptar los términos y condiciones'],
      ['sin privacidad', { aceptaciones: ['terminos'] }, 'Debes aceptar la política de tratamiento de datos personales'],
      ['rol admin', { rol: 'admin' }, 'El rol debe ser cliente o conductor'],
      ['contraseña corta', { password: 'abc123' }, 'La contraseña debe tener mínimo 8 caracteres e incluir letras y números'],
      ['contraseña sin números', { password: 'abcdefgh' }, 'La contraseña debe tener mínimo 8 caracteres e incluir letras y números'],
      ['contraseña sin letras', { password: '12345678' }, 'La contraseña debe tener mínimo 8 caracteres e incluir letras y números'],
      ['correo inválido', { email: 'no-es-correo' }, 'Ingresa un correo válido'],
      ['campo extra app_metadata', { app_metadata: { role: 'admin' } }, 'El campo "app_metadata" no está permitido'],
    ])('400 %s, sin crear la cuenta', async (_caso, cambio, mensaje) => {
      const res = await http().post('/auth/register').send({ ...REGISTRO, ...cambio }).expect(400);
      expect(res.body).toEqual({ statusCode: 400, message: mensaje });
      expect(gateway.createUser).not.toHaveBeenCalled();
    });

    it('201 conductor: registra sus 3 documentos con la versión vigente (CA-02)', async () => {
      await http()
        .post('/auth/register')
        .send({ ...REGISTRO, rol: 'conductor', aceptaciones: ['terminos_conductor', 'privacidad', 'antecedentes'] })
        .expect(201);
      expect(legal.aceptaciones.registrar.mock.calls.map(([, , tipo, version]) => `${tipo} ${version}`)).toEqual([
        'terminos_conductor 1.0',
        'privacidad 2.0',
        'antecedentes 1.0',
      ]);
    });

    it.each([
      ['conductor con los documentos de cliente', { rol: 'conductor' }, 'Debes aceptar los términos y condiciones para conductores'],
      ['cliente con un documento de más', { aceptaciones: ['terminos', 'privacidad', 'servicio'] }, 'Ese documento no aplica para tu cuenta'],
      ['tipo inexistente', { aceptaciones: ['terminos', 'privacidad', 'nada'] }, 'El tipo de documento no existe'],
      ['sin aceptaciones', { aceptaciones: undefined }, 'Debes aceptar los documentos del registro'],
      ['formato de HU01', { aceptaciones: undefined, aceptaTerminos: true }, 'El campo "aceptaTerminos" no está permitido'],
    ])('400 %s, sin crear la cuenta (CA-04)', async (_caso, cambio, mensaje) => {
      const res = await http().post('/auth/register').send({ ...REGISTRO, ...cambio }).expect(400);
      expect(res.body).toEqual({ statusCode: 400, message: mensaje });
      expect(gateway.createUser).not.toHaveBeenCalled();
      expect(legal.aceptaciones.registrar).not.toHaveBeenCalled();
    });

    it('409 si el correo ya existe', async () => {
      gateway.createUser.mockRejectedValue(new ConflictException('Ya existe una cuenta con este correo'));
      const res = await http().post('/auth/register').send(REGISTRO).expect(409);
      expect(res.body).toEqual({ statusCode: 409, message: 'Ya existe una cuenta con este correo' });
    });

    it('500 y borra el usuario si fallan las aceptaciones (RF-05)', async () => {
      legal.aceptaciones.registrar.mockRejectedValue(new Error('RLS'));
      const res = await http().post('/auth/register').send(REGISTRO).expect(500);
      expect(res.body).toEqual({
        statusCode: 500,
        message: 'No se pudo completar el registro. Intenta de nuevo',
      });
      expect(gateway.deleteUser).toHaveBeenCalledWith('user-1');
    });

    it('429 en el registro número 11 de la misma IP en una hora', async () => {
      for (let i = 0; i < 10; i++) {
        await http().post('/auth/register').send(REGISTRO).expect(201);
      }
      const res = await http().post('/auth/register').send(REGISTRO).expect(429);
      expect(res.body.message).toBe('Demasiados intentos. Intenta de nuevo en unos minutos');
      expect(gateway.createUser).toHaveBeenCalledTimes(10);
    });
  });

  describe('POST /auth/login', () => {
    const LOGIN = { email: 'a@b.co', password: 'Lavado2026' };

    it('200 con la sesión', async () => {
      const res = await http().post('/auth/login').send(LOGIN).expect(200);
      expect(res.body).toEqual(SESION_AL_DIA);
    });

    it('401 con el mismo mensaje cuando las credenciales no sirven', async () => {
      gateway.signIn.mockRejectedValue(new UnauthorizedException('Correo o contraseña incorrectos'));
      const res = await http().post('/auth/login').send(LOGIN).expect(401);
      expect(res.body).toEqual({ statusCode: 401, message: 'Correo o contraseña incorrectos' });
    });

    it('400 sin contraseña', async () => {
      const res = await http().post('/auth/login').send({ email: 'a@b.co' }).expect(400);
      expect(res.body.message).toBe('Ingresa tu contraseña');
    });

    it('429 en el 6.º intento en 15 minutos, sin llamar a Supabase', async () => {
      gateway.signIn.mockRejectedValue(new UnauthorizedException('Correo o contraseña incorrectos'));
      for (let i = 0; i < 5; i++) {
        await http().post('/auth/login').send(LOGIN).expect(401);
      }
      gateway.signIn.mockResolvedValue(SESION);
      const res = await http().post('/auth/login').send(LOGIN).expect(429);
      expect(res.body).toEqual({
        statusCode: 429,
        message: 'Demasiados intentos. Intenta de nuevo en unos minutos',
      });
      expect(gateway.signIn).toHaveBeenCalledTimes(5);
    });

    it('el límite de login no consume el de registro', async () => {
      for (let i = 0; i < 6; i++) await http().post('/auth/login').send(LOGIN);
      await http().post('/auth/register').send(REGISTRO).expect(201);
    });
  });

  describe('POST /auth/refresh', () => {
    it('200 con el par nuevo', async () => {
      const res = await http().post('/auth/refresh').send({ refreshToken: 'r1' }).expect(200);
      expect(res.body).toEqual(SESION_AL_DIA);
      expect(gateway.refresh).toHaveBeenCalledWith('r1');
    });

    it('401 si el refresh token no sirve', async () => {
      gateway.refresh.mockRejectedValue(
        new UnauthorizedException('Tu sesión expiró. Inicia sesión de nuevo'),
      );
      const res = await http().post('/auth/refresh').send({ refreshToken: 'usado' }).expect(401);
      expect(res.body.message).toBe('Tu sesión expiró. Inicia sesión de nuevo');
    });

    it('400 sin refreshToken', async () => {
      await http().post('/auth/refresh').send({}).expect(400);
    });
  });

  describe('POST /auth/logout', () => {
    it('204 y revoca la sesión del token', async () => {
      const auth = await bearer('cliente');
      await http().post('/auth/logout').set('Authorization', auth).expect(204);
      expect(gateway.signOut).toHaveBeenCalledWith(auth.slice('Bearer '.length));
    });

    it('204 también para una cuenta sin rol (RF-33)', async () => {
      await http().post('/auth/logout').set('Authorization', await bearer(null)).expect(204);
    });

    it('401 sin token', async () => {
      await http().post('/auth/logout').expect(401);
      expect(gateway.signOut).not.toHaveBeenCalled();
    });
  });

  describe('POST /auth/complete-registration', () => {
    const COMPLETAR = { rol: 'conductor', aceptaciones: ['terminos_conductor', 'privacidad', 'antecedentes'] };

    it('200 para una cuenta sin rol: registra aceptaciones y asigna el rol', async () => {
      const res = await http()
        .post('/auth/complete-registration')
        .set('Authorization', await bearer(null))
        .send(COMPLETAR)
        .expect(200);
      expect(res.body).toEqual({
        user: { id: 'user-1', email: 'user-1@e2e.test', role: 'conductor', profileCompleted: false, identidadVerificada: false, politicasPendientes: [], estadoCuenta: 'activa' },
      });
      expect(legal.aceptaciones.registrar.mock.calls.map(([, , tipo, version]) => `${tipo} ${version}`)).toEqual([
        'terminos_conductor 1.0',
        'privacidad 2.0',
        'antecedentes 1.0',
      ]);
      expect(gateway.setUserRole).toHaveBeenCalledWith('user-1', 'conductor');
    });

    it('409 si la cuenta ya tiene rol', async () => {
      gateway.getUserRole.mockResolvedValue('cliente');
      const res = await http()
        .post('/auth/complete-registration')
        .set('Authorization', await bearer('cliente'))
        .send(COMPLETAR)
        .expect(409);
      expect(res.body).toEqual({ statusCode: 409, message: 'Tu registro ya está completo' });
      expect(gateway.setUserRole).not.toHaveBeenCalled();
    });

    it.each([
      ['rol admin', { rol: 'admin' }, 'El rol debe ser cliente o conductor'],
      ['sin términos', { aceptaciones: ['privacidad', 'antecedentes'] }, 'Debes aceptar los términos y condiciones para conductores'],
      ['sin privacidad', { aceptaciones: ['terminos_conductor', 'antecedentes'] }, 'Debes aceptar la política de tratamiento de datos personales'],
      ['campo extra role', { role: 'admin' }, 'El campo "role" no está permitido'],
    ])('400 %s, sin asignar rol', async (_caso, cambio, mensaje) => {
      const res = await http()
        .post('/auth/complete-registration')
        .set('Authorization', await bearer(null))
        .send({ ...COMPLETAR, ...cambio })
        .expect(400);
      expect(res.body).toEqual({ statusCode: 400, message: mensaje });
      expect(legal.aceptaciones.registrar).not.toHaveBeenCalled();
      expect(gateway.setUserRole).not.toHaveBeenCalled();
    });

    it('401 sin token', async () => {
      await http().post('/auth/complete-registration').send(COMPLETAR).expect(401);
    });
  });

  describe('GET /me', () => {
    it('200 con id, email y rol tomados del token', async () => {
      const res = await http().get('/me').set('Authorization', await bearer('conductor')).expect(200);
      expect(res.body).toEqual({
        id: 'user-1',
        email: 'user-1@e2e.test',
        role: 'conductor',
        profileCompleted: false,
        identidadVerificada: false,
        politicasPendientes: [],
        estadoCuenta: 'activa',
      });
    });

    it('perfil e identidad salen de la tabla, no de user_metadata del token (CA-20)', async () => {
      gateway.getPerfil.mockResolvedValue({ identidadVerificada: false, names: 'DE LA TABLA' });
      const token = await new SignJWT({
        email: 'user-1@e2e.test',
        role: 'authenticated',
        app_metadata: { role: 'cliente' },
        user_metadata: { profile_completed: true, names: 'EDITADO', documentNumber: '999' },
      })
        .setProtectedHeader({ alg: 'ES256', kid: 'e2e' })
        .setSubject('user-1')
        .setIssuer(ISSUER)
        .setAudience('authenticated')
        .setIssuedAt()
        .setExpirationTime('1h')
        .sign(llave);
      const res = await http().get('/me').set('Authorization', `Bearer ${token}`).expect(200);
      expect(res.body).toMatchObject({ profileCompleted: true, identidadVerificada: false, names: 'DE LA TABLA' });
      expect(res.body.documentNumber).toBeUndefined();
    });

    it('401 sin token', async () => {
      const res = await http().get('/me').expect(401);
      expect(res.body).toEqual({ statusCode: 401, message: 'Debes iniciar sesión' });
    });

    it('401 con un token firmado por otra llave', async () => {
      const { privateKey: otra } = await crearLlaves();
      await http().get('/me').set('Authorization', `Bearer ${await emitirToken(otra, 'admin')}`).expect(401);
    });

    it('403 para una cuenta sin rol (RF-33)', async () => {
      const res = await http().get('/me').set('Authorization', await bearer(null)).expect(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'Completa tu registro para continuar' });
    });
  });

  describe('re-aceptación (RF-12, RF-13, CA-08, CA-09)', () => {
    // user-1 (cliente) aceptó las 1.0 y ahora están vigentes las 2.0.
    beforeEach(async () => {
      await app.close();
      legal = reposLegalFalsos({
        'user-1': [
          { tipo: 'terminos', version: '1.0', aceptadoAt: '2026-01-01T00:00:00.000Z' },
          { tipo: 'privacidad', version: '1.0', aceptadoAt: '2026-01-01T00:00:00.000Z' },
        ],
      });
      app = await crearApp(gateway, jwks, legal);
    });

    it('login y refresh traen los documentos pendientes', async () => {
      const login = await http().post('/auth/login').send({ email: 'a@b.co', password: 'Lavado2026' }).expect(200);
      expect(login.body.user.politicasPendientes).toEqual(['terminos', 'privacidad']);
      const refresh = await http().post('/auth/refresh').send({ refreshToken: 'refresh-e2e' }).expect(200);
      expect(refresh.body.user.politicasPendientes).toEqual(['terminos', 'privacidad']);
    });

    it('versión nueva → /me 403 → acepta ambas → /me 200 (sin servicio ni biometria)', async () => {
      const auth = await bearer('cliente');
      const bloqueado = await http().get('/me').set('Authorization', auth).expect(403);
      expect(bloqueado.body).toEqual({ statusCode: 403, message: 'Debes aceptar la nueva versión de nuestras políticas' });

      for (const tipo of ['terminos', 'privacidad']) {
        await http().post('/aceptaciones').set('Authorization', auth).send({ tipo }).expect(201);
      }

      const res = await http().get('/me').set('Authorization', auth).expect(200);
      expect(res.body.politicasPendientes).toEqual([]);
    });

    it('aceptar solo una no basta', async () => {
      const auth = await bearer('cliente');
      await http().post('/aceptaciones').set('Authorization', auth).send({ tipo: 'terminos' }).expect(201);
      await http().get('/me').set('Authorization', auth).expect(403);
    });

    it('con pendientes puede leer los documentos, consultar pendientes y cerrar sesión', async () => {
      const auth = await bearer('cliente');
      await http().get('/legal/politica-servicio-cancelacion').set('Authorization', auth).expect(200);
      const pendientes = await http().get('/aceptaciones/pendientes').set('Authorization', auth).expect(200);
      expect(pendientes.body.map((p: { tipo: string }) => p.tipo)).toEqual(['terminos', 'privacidad']);
      await http().post('/auth/logout').set('Authorization', auth).expect(204);
    });

    it('admin no tiene documentos del registro: nunca queda bloqueado', async () => {
      await http().get('/admin/ping').set('Authorization', await bearer('admin')).expect(200);
    });
  });

  describe('GET /admin/ping', () => {
    it('200 para admin', async () => {
      const res = await http().get('/admin/ping').set('Authorization', await bearer('admin')).expect(200);
      expect(res.body).toEqual({ ok: true });
    });

    it.each(['cliente', 'conductor'] as const)('403 para %s (CA-14)', async (role) => {
      const res = await http().get('/admin/ping').set('Authorization', await bearer(role)).expect(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'No tienes permiso para esta acción' });
    });

    it('401 sin token', async () => {
      await http().get('/admin/ping').expect(401);
    });
  });
});
