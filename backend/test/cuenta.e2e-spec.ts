import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import type { FilaEstadoCuenta } from '../src/cuenta/domain/estado-cuenta.js';
import {
  ACEPTO_TODO,
  crearApp,
  crearLlaves,
  emitirToken,
  estadoCuentaVacio,
  cuentaRepoFalso,
  gatewayFalso,
  reposLegalFalsos,
  type GatewayFalso,
} from './helpers.js';

// HU33: DELETE /cuenta, el guard de estado de cuenta y la lectura del administrador. Todo con fakes: nunca llega a Supabase.
const MSG_EXPIRADA = 'Tu sesión expiró. Inicia sesión de nuevo';

const fila = (estado: FilaEstadoCuenta['estado'], extra: Partial<FilaEstadoCuenta> = {}): FilaEstadoCuenta => ({
  estado,
  biometriaRevocadaAt: null,
  biometriaReaceptadaAt: null,
  ...extra,
});

describe('HU33 eliminación de cuenta (e2e)', () => {
  let llave: CryptoKey;
  let jwks: Awaited<ReturnType<typeof crearLlaves>>['jwks'];
  let app: INestApplication;
  let gateway: GatewayFalso;
  let estados: ReturnType<typeof estadoCuentaVacio>;
  let cuenta: Record<string, ReturnType<typeof vi.fn>>;

  beforeAll(async () => {
    const llaves = await crearLlaves();
    llave = llaves.privateKey;
    jwks = llaves.jwks;
  });

  // Una app nueva por prueba: el límite de intentos es por ruta y por IP y vive en memoria de la app.
  async function levantar(acepto = ACEPTO_TODO) {
    gateway = gatewayFalso();
    gateway.getUserRole.mockResolvedValue('cliente');
    estados = estadoCuentaVacio();
    cuenta = cuentaRepoFalso() as Record<string, ReturnType<typeof vi.fn>>;
    cuenta.iniciarEliminacion.mockResolvedValue({ tipo: 'iniciada', solicitudId: 'sol-1' });
    cuenta.anonimizar.mockResolvedValue({ ok: true });
    cuenta.cerrarEliminacion.mockResolvedValue(undefined);
    app = await crearApp(gateway, jwks, reposLegalFalsos({ 'user-1': acepto }), undefined, estados, cuenta);
  }
  afterEach(async () => {
    await app?.close();
  });

  const token = (role: 'cliente' | 'conductor' | 'admin' | null, sub = 'user-1') => emitirToken(llave, role, sub);
  const eliminar = async (t: string | null, ruta = '/cuenta') => {
    const req = request(app.getHttpServer()).delete(ruta);
    return t ? req.set('Authorization', `Bearer ${t}`) : req;
  };

  describe('DELETE /cuenta', () => {
    it('sin sesión → 401 y no toca nada', async () => {
      await levantar();
      const res = await eliminar(null);
      expect(res.status).toBe(401);
      expect(cuenta.iniciarEliminacion).not.toHaveBeenCalled();
    });

    it('elimina la cuenta del token: 200 { completada, diditPendiente } y borra SOLO ese usuario de Auth', async () => {
      await levantar();
      const res = await eliminar(await token('cliente'));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ estado: 'completada', diditPendiente: false });
      expect(gateway.deleteUser).toHaveBeenCalledTimes(1);
      expect(gateway.deleteUser).toHaveBeenCalledWith('user-1');
      expect(cuenta.iniciarEliminacion).toHaveBeenCalledWith('user-1', 'cliente', 'app');
      expect(cuenta.cerrarEliminacion).toHaveBeenCalledWith('user-1', 'sol-1');
    });

    it('NO se puede apuntar a otra cuenta: un id en la URL no existe (404) y uno en el cuerpo se ignora', async () => {
      await levantar();
      const enUrl = await eliminar(await token('cliente', 'user-1'), '/cuenta/user-2');
      expect(enUrl.status).toBe(404);
      expect(gateway.deleteUser).not.toHaveBeenCalled();

      const enCuerpo = await request(app.getHttpServer())
        .delete('/cuenta')
        .set('Authorization', `Bearer ${await token('cliente', 'user-1')}`)
        .send({ userId: 'user-2', id: 'user-2' });
      expect(enCuerpo.status).toBe(200);
      expect(gateway.deleteUser).toHaveBeenCalledTimes(1);
      expect(gateway.deleteUser).toHaveBeenCalledWith('user-1');
      expect(cuenta.iniciarEliminacion).not.toHaveBeenCalledWith('user-2', expect.anything(), expect.anything());
    });

    it('con el id de OTRA cuenta en la URL, en el cuerpo y en la consulta a la vez: la ajena no se toca y solo se elimina la del token', async () => {
      await levantar();
      const ajena = 'user-ajeno';
      // En la URL no hay ruta (404), así que lo único que llega al caso de uso es la llamada sin id.
      expect((await eliminar(await token('cliente', 'user-1'), `/cuenta/${ajena}`)).status).toBe(404);
      const res = await request(app.getHttpServer())
        .delete(`/cuenta?userId=${ajena}&id=${ajena}`)
        .set('Authorization', `Bearer ${await token('cliente', 'user-1')}`)
        .send({ userId: ajena, id: ajena, user_id: ajena, cuentaId: ajena });
      expect(res.status).toBe(200);

      // Nada de lo escrito en repositorios o gateway se hizo con la cuenta ajena.
      const usados = JSON.stringify([
        ...cuenta.iniciarEliminacion.mock.calls,
        ...cuenta.anonimizar.mock.calls,
        ...cuenta.cerrarEliminacion.mock.calls,
        ...gateway.deleteUser.mock.calls,
        ...gateway.getUserRole.mock.calls,
      ]);
      expect(usados).not.toContain(ajena);
      expect(gateway.deleteUser).toHaveBeenCalledTimes(1);
      expect(gateway.deleteUser).toHaveBeenCalledWith('user-1');
      expect(cuenta.anonimizar).toHaveBeenCalledWith('user-1', 'sol-1');
    });

    it('el token de otro usuario solo afecta a esa otra cuenta, nunca a la primera', async () => {
      await levantar();
      await eliminar(await token('conductor', 'user-9'));
      expect(cuenta.iniciarEliminacion).toHaveBeenCalledWith('user-9', 'cliente', 'app');
      expect(gateway.deleteUser).toHaveBeenCalledWith('user-9');
      expect(gateway.deleteUser).not.toHaveBeenCalledWith('user-1');
    });

    it('un administrador → 403 con su mensaje y no toca nada (aunque su token diga cliente)', async () => {
      await levantar();
      gateway.getUserRole.mockResolvedValue('admin');
      const res = await eliminar(await token('cliente'));
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'Un administrador no puede eliminar su cuenta desde la app' });
      expect(cuenta.iniciarEliminacion).not.toHaveBeenCalled();
    });

    it('una cuenta sin rol (token sin role) también puede eliminarse', async () => {
      await levantar();
      gateway.getUserRole.mockResolvedValue(null);
      const res = await eliminar(await token(null));
      expect(res.status).toBe(200);
      expect(cuenta.iniciarEliminacion).toHaveBeenCalledWith('user-1', null, 'app');
    });

    it('con políticas pendientes de aceptar también puede eliminar (no la bloquea la re-aceptación)', async () => {
      await levantar([]);
      const res = await eliminar(await token('cliente'));
      expect(res.status).toBe(200);
    });

    it.each([
      ['SERVICIO_EN_CURSO', 'Tienes un servicio en curso. Si el conductor aún no llegó por tu vehículo, puedes cancelarlo; si no, podrás continuar cuando termine'],
      ['PAGO_PENDIENTE', 'Tienes un pago pendiente. Págalo antes de continuar'],
    ])('bloqueo %s → 409 con { statusCode, message, code } y no se borra nada', async (codigo, mensaje) => {
      await levantar();
      cuenta.iniciarEliminacion.mockResolvedValue({ tipo: 'bloqueo', codigo });
      const res = await eliminar(await token('cliente'));
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ statusCode: 409, message: mensaje, code: codigo });
      expect(cuenta.anonimizar).not.toHaveBeenCalled();
      expect(gateway.deleteUser).not.toHaveBeenCalled();
    });

    it('SERVICIOS_SOLICITADOS → 409 y el mensaje pide cancelar los servicios solicitados (HU29)', async () => {
      await levantar();
      cuenta.iniciarEliminacion.mockResolvedValue({ tipo: 'bloqueo', codigo: 'SERVICIOS_SOLICITADOS' });
      const res = await eliminar(await token('cliente'));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SERVICIOS_SOLICITADOS');
      expect(res.body.message).toBe('Cancela tus servicios solicitados antes de continuar');
    });

    it('si falla un paso → 500 con code ELIMINACION_FALLIDA y la solicitud queda fallida; el reintento termina', async () => {
      await levantar();
      gateway.deleteUser.mockRejectedValueOnce(new Error('Supabase Auth: unexpected_failure (HTTP 500)'));
      const falla = await eliminar(await token('cliente'));
      expect(falla.status).toBe(500);
      expect(falla.body).toEqual({
        statusCode: 500,
        message: 'No pudimos terminar de eliminar tu cuenta. Intenta de nuevo',
        code: 'ELIMINACION_FALLIDA',
      });
      expect(cuenta.marcarFallida).toHaveBeenCalledWith('sol-1', 'auth');

      const ok = await eliminar(await token('cliente'));
      expect(ok.status).toBe(200);
      expect(cuenta.cerrarEliminacion).toHaveBeenCalledTimes(1);
    });

    it('migración 2 sin ejecutar → 503 ELIMINACION_NO_DISPONIBLE', async () => {
      await levantar();
      cuenta.iniciarEliminacion.mockResolvedValue({ tipo: 'esquema_no_listo' });
      const res = await eliminar(await token('cliente'));
      expect(res.status).toBe(503);
      expect(res.body.code).toBe('ELIMINACION_NO_DISPONIBLE');
    });

    it('límite de intentos: el sexto en 15 minutos desde la misma IP → 429', async () => {
      await levantar();
      cuenta.iniciarEliminacion.mockResolvedValue({ tipo: 'bloqueo', codigo: 'PAGO_PENDIENTE' });
      const t = await token('cliente');
      for (let i = 0; i < 5; i++) expect((await eliminar(t)).status).toBe(409);
      const sexta = await eliminar(t);
      expect(sexta.status).toBe(429);
      expect(sexta.body.message).toBe('Demasiados intentos. Intenta de nuevo en unos minutos');
    });
  });

  describe('límite de intentos por ruta', () => {
    const login = () => request(app.getHttpServer()).post('/auth/login').send({ email: 'a@b.co', password: 'Lavado2026' });

    it('los intentos de borrado NO consumen el cupo de login', async () => {
      await levantar();
      cuenta.iniciarEliminacion.mockResolvedValue({ tipo: 'bloqueo', codigo: 'PAGO_PENDIENTE' });
      const t = await token('cliente');
      for (let i = 0; i < 5; i++) expect((await eliminar(t)).status).toBe(409);
      expect((await eliminar(t)).status).toBe(429);

      // El login, desde la misma IP, conserva sus 5 intentos completos.
      for (let i = 0; i < 5; i++) expect((await login()).status).toBe(200);
      expect((await login()).status).toBe(429);
    });

    it('y los intentos de login NO consumen el cupo de borrado', async () => {
      await levantar();
      for (let i = 0; i < 5; i++) expect((await login()).status).toBe(200);
      expect((await login()).status).toBe(429);

      const t = await token('cliente');
      for (let i = 0; i < 5; i++) expect((await eliminar(t)).status).toBe(200);
      expect((await eliminar(t)).status).toBe(429);
    });
  });

  describe('estado de la cuenta (guard global)', () => {
    it('cuenta eliminada: el token anterior recibe 401 en cualquier ruta, también en DELETE /cuenta', async () => {
      await levantar();
      estados.estadoDe.mockResolvedValue(fila('eliminada'));
      const t = await token('cliente');
      for (const ruta of ['/me', '/servicios', '/legal']) {
        // /legal es público: no consulta el estado.
        const res = await request(app.getHttpServer()).get(ruta).set('Authorization', `Bearer ${t}`);
        expect(res.status, ruta).toBe(ruta === '/legal' ? 200 : 401);
        if (ruta !== '/legal') expect(res.body.message).toBe(MSG_EXPIRADA);
      }
      const borrar = await eliminar(t);
      expect(borrar.status).toBe(401);
      expect(cuenta.iniciarEliminacion).not.toHaveBeenCalled();
    });

    it('FALLA CERRADO: si no puede leer estado_cuenta → 503 ESTADO_CUENTA_NO_DISPONIBLE en rutas autenticadas', async () => {
      await levantar();
      estados.estadoDe.mockRejectedValue(new Error('No se pudo leer el estado de la cuenta (08006)'));
      const res = await request(app.getHttpServer()).get('/me').set('Authorization', `Bearer ${await token('cliente')}`);
      expect(res.status).toBe(503);
      expect(res.body).toEqual({
        statusCode: 503,
        message: 'Servicio no disponible. Intenta de nuevo en unos minutos',
        code: 'ESTADO_CUENTA_NO_DISPONIBLE',
      });
    });

    it('las rutas públicas no dependen de estado_cuenta (login, renovación, documentos legales)', async () => {
      await levantar();
      estados.estadoDe.mockRejectedValue(new Error('caído'));
      expect((await request(app.getHttpServer()).get('/legal')).status).toBe(200);
    });

    it('cuenta eliminando: GET /me responde con estadoCuenta; el resto → 409 ELIMINACION_EN_CURSO; logout y reintento pasan', async () => {
      await levantar();
      estados.estadoDe.mockResolvedValue(fila('eliminando'));
      const t = await token('cliente');
      const me = await request(app.getHttpServer()).get('/me').set('Authorization', `Bearer ${t}`);
      expect(me.status).toBe(200);
      expect(me.body.estadoCuenta).toBe('eliminando');

      const otra = await request(app.getHttpServer()).get('/servicios').set('Authorization', `Bearer ${t}`);
      expect(otra.status).toBe(409);
      expect(otra.body).toEqual({
        statusCode: 409,
        message: 'Tu eliminación quedó a medias. Termínala para continuar',
        code: 'ELIMINACION_EN_CURSO',
      });

      expect((await request(app.getHttpServer()).post('/auth/logout').set('Authorization', `Bearer ${t}`)).status).toBe(204);
      expect((await eliminar(t)).status).toBe(200);
    });

    it('cuenta desactivada: GET /me responde y puede eliminarse; crear servicios → 403 CUENTA_DESACTIVADA', async () => {
      await levantar();
      estados.estadoDe.mockResolvedValue(fila('desactivada'));
      const t = await token('cliente');
      const me = await request(app.getHttpServer()).get('/me').set('Authorization', `Bearer ${t}`);
      expect(me.status).toBe(200);
      expect(me.body.estadoCuenta).toBe('desactivada');

      const crear = await request(app.getHttpServer())
        .post('/servicios')
        .set('Authorization', `Bearer ${t}`)
        .send({});
      expect(crear.status).toBe(403);
      expect(crear.body).toEqual({
        statusCode: 403,
        message: 'Tu cuenta está desactivada. Reactívala o elimínala',
        code: 'CUENTA_DESACTIVADA',
      });

      expect((await eliminar(t)).status).toBe(200);
    });

    it('/me de una cuenta normal incluye estadoCuenta = activa (campo aditivo)', async () => {
      await levantar();
      const res = await request(app.getHttpServer()).get('/me').set('Authorization', `Bearer ${await token('cliente')}`);
      expect(res.status).toBe(200);
      expect(res.body.estadoCuenta).toBe('activa');
    });
  });

  describe('GET /admin/solicitudes-eliminacion', () => {
    const resumen = {
      id: 'sol-1',
      tipo: 'eliminacion',
      canal: 'app',
      estado: 'completada',
      rol: 'cliente',
      codigoRechazo: null,
      pasoFallido: null,
      solicitadaAt: '2026-10-06T15:00:00.000Z',
      atendidaAt: '2026-10-06T15:00:03.000Z',
      diditPendiente: true,
      diditIntentos: 1,
      diditUltimoError: 'HTTP 500',
      diditConfirmadoAt: null,
      diditRequiereAtencion: false,
    };

    it('el administrador las lee, con filtros, y sin UUID de la persona ni ids de Didit', async () => {
      await levantar();
      cuenta.listarSolicitudes.mockResolvedValue([resumen]);
      const res = await request(app.getHttpServer())
        .get('/admin/solicitudes-eliminacion?estado=completada&diditPendiente=true')
        .set('Authorization', `Bearer ${await token('admin', 'admin-1')}`);
      expect(res.status).toBe(200);
      expect(res.body).toEqual([resumen]);
      expect(cuenta.listarSolicitudes).toHaveBeenCalledWith({
        estado: 'completada',
        tipo: undefined,
        diditPendiente: true,
      });
      expect(JSON.stringify(res.body)).not.toMatch(/user_id|userId|sesion/i);
    });

    it.each(['cliente', 'conductor'] as const)('un %s NO puede leerlas → 403', async (rol) => {
      await levantar();
      const res = await request(app.getHttpServer())
        .get('/admin/solicitudes-eliminacion')
        .set('Authorization', `Bearer ${await token(rol)}`);
      expect(res.status).toBe(403);
      expect(cuenta.listarSolicitudes).not.toHaveBeenCalled();
    });

    it('sin sesión → 401 y un filtro inválido → 400 en español', async () => {
      await levantar();
      expect((await request(app.getHttpServer()).get('/admin/solicitudes-eliminacion')).status).toBe(401);
      const mal = await request(app.getHttpServer())
        .get('/admin/solicitudes-eliminacion?estado=otro')
        .set('Authorization', `Bearer ${await token('admin', 'admin-1')}`);
      expect(mal.status).toBe(400);
      expect(mal.body.message).toBe('El estado no es válido');
    });
  });
});
