import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { DiditService } from '../src/didit/application/didit.service.js';
import type { FilaEstadoCuenta } from '../src/cuenta/domain/estado-cuenta.js';
import {
  ACEPTO_TODO,
  VIGENTES,
  crearApp,
  crearLlaves,
  cuentaRepoFalso,
  emitirToken,
  estadoCuentaVacio,
  gatewayFalso,
  reposLegalFalsos,
  type GatewayFalso,
} from './helpers.js';

// HU33, entrega 2: revocar la autorización biométrica, cuenta desactivada y reactivación. Todo con fakes (nunca llega a Supabase).
const REVOCADA = '2026-10-06T10:00:00.000Z';
const REACEPTADA = '2026-10-06T11:00:00.000Z';
const BIOMETRIA = { tipo: 'biometria' as const, slug: 'autorizacion-biometricos', titulo: 'Autorización biométrica', version: '1.0', vigenteDesde: '2026-10-01' };

const fila = (estado: FilaEstadoCuenta['estado'], extra: Partial<FilaEstadoCuenta> = {}): FilaEstadoCuenta => ({
  estado,
  biometriaRevocadaAt: null,
  biometriaReaceptadaAt: null,
  ...extra,
});

describe('HU33 entrega 2: cuenta desactivada (e2e)', () => {
  let llave: CryptoKey;
  let jwks: Awaited<ReturnType<typeof crearLlaves>>['jwks'];
  let app: INestApplication;
  let gateway: GatewayFalso;
  let estados: ReturnType<typeof estadoCuentaVacio>;
  let cuenta: Record<string, ReturnType<typeof vi.fn>>;
  let didit: { createSession: ReturnType<typeof vi.fn>; verifyStatusAndSync: ReturnType<typeof vi.fn> };

  beforeAll(async () => {
    const llaves = await crearLlaves();
    llave = llaves.privateKey;
    jwks = llaves.jwks;
  });

  async function levantar() {
    gateway = gatewayFalso();
    gateway.getUserRole.mockResolvedValue('cliente');
    estados = estadoCuentaVacio();
    cuenta = cuentaRepoFalso() as Record<string, ReturnType<typeof vi.fn>>;
    didit = { createSession: vi.fn().mockResolvedValue({ session_id: 's', url: 'https://didit.invalid/s' }), verifyStatusAndSync: vi.fn().mockResolvedValue({ resultado: 'aprobado' }) };
    // Con la autorización biométrica vigente y aceptada, y todo lo demás al día.
    const legal = reposLegalFalsos({ 'user-1': [...ACEPTO_TODO, { tipo: 'biometria', version: '1.0', aceptadoAt: '2026-10-01T00:00:00.000Z' }] });
    legal.documentos.vigentePorTipo.mockImplementation(async (tipo: string) => [...VIGENTES, BIOMETRIA].find((d) => d.tipo === tipo) ?? null);
    app = await crearApp(
      gateway,
      jwks,
      legal,
      (b) => b.overrideProvider(DiditService).useValue(didit),
      estados,
      cuenta,
    );
  }
  afterEach(async () => {
    await app?.close();
  });

  const token = (role: 'cliente' | 'conductor' | 'admin' = 'cliente') => emitirToken(llave, role);
  const get = async (ruta: string, role: 'cliente' | 'conductor' | 'admin' = 'cliente') =>
    request(app.getHttpServer()).get(ruta).set('Authorization', `Bearer ${await token(role)}`);
  const post = async (ruta: string, cuerpo?: object, role: 'cliente' | 'conductor' | 'admin' = 'cliente') =>
    request(app.getHttpServer()).post(ruta).set('Authorization', `Bearer ${await token(role)}`).send(cuerpo ?? {});

  describe('POST /cuenta/biometria/revocar', () => {
    it('sin sesión → 401', async () => {
      await levantar();
      expect((await request(app.getHttpServer()).post('/cuenta/biometria/revocar')).status).toBe(401);
    });

    it('revoca y devuelve la cuenta desactivada; usa el id y el rol del token', async () => {
      await levantar();
      cuenta.revocarBiometria.mockResolvedValue({ tipo: 'revocada', solicitudId: 'sol-1' });
      const res = await post('/cuenta/biometria/revocar');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ estado: 'desactivada', diditPendiente: false });
      expect(cuenta.revocarBiometria).toHaveBeenCalledWith('user-1', 'cliente', 'app');
    });

    it('un administrador → 403 y no toca nada', async () => {
      await levantar();
      const res = await post('/cuenta/biometria/revocar', undefined, 'admin');
      expect(res.status).toBe(403);
      expect(cuenta.revocarBiometria).not.toHaveBeenCalled();
    });

    it.each([
      ['SERVICIO_EN_CURSO', 'Tienes un servicio en curso. Si el conductor aún no llegó por tu vehículo, puedes cancelarlo; si no, podrás continuar cuando termine'],
      ['PAGO_PENDIENTE', 'Tienes un pago pendiente. Págalo antes de continuar'],
    ])('bloqueo %s → 409 con { statusCode, message, code }', async (codigo, mensaje) => {
      await levantar();
      cuenta.revocarBiometria.mockResolvedValue({ tipo: 'bloqueo', codigo });
      const res = await post('/cuenta/biometria/revocar');
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ statusCode: 409, message: mensaje, code: codigo });
    });

    it('con la cuenta ya desactivada, el guard no la deja revocar otra vez (403 CUENTA_DESACTIVADA)', async () => {
      await levantar();
      estados.estadoDe.mockResolvedValue(fila('desactivada', { biometriaRevocadaAt: REVOCADA }));
      const res = await post('/cuenta/biometria/revocar');
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('CUENTA_DESACTIVADA');
    });
  });

  describe('matriz de rutas con la cuenta desactivada (RF-72)', () => {
    beforeEach(async () => {
      await levantar();
      estados.estadoDe.mockResolvedValue(fila('desactivada', { biometriaRevocadaAt: REVOCADA }));
    });

    it('PERMITIDAS: /me, logout, documentos y aceptaciones, y /cuenta (eliminar, reaceptar, reactivar)', async () => {
      const me = await get('/me');
      expect(me.status).toBe(200);
      expect(me.body.estadoCuenta).toBe('desactivada');
      expect((await request(app.getHttpServer()).post('/auth/logout').set('Authorization', `Bearer ${await token()}`)).status).toBe(204);
      expect((await get('/aceptaciones/estado?tipo=biometria')).status).toBe(200);
      expect((await get('/aceptaciones/pendientes')).status).toBe(200);
      expect((await post('/aceptaciones', { tipo: 'biometria' })).status).toBe(201);
      expect((await get('/legal')).status).toBe(200); // pública
    });

    it('NO PERMITIDAS: crear servicios, listar servicios, vehículos y las rutas de licencia → 403 CUENTA_DESACTIVADA', async () => {
      for (const [metodo, ruta] of [
        ['post', '/servicios'],
        ['get', '/servicios'],
        ['get', '/vehiculos'],
        ['post', '/didit/licencia/session'],
        ['post', '/didit/licencia/verify-status'],
      ] as const) {
        const res = metodo === 'get' ? await get(ruta) : await post(ruta, {});
        expect(res.status, `${metodo} ${ruta}`).toBe(403);
        expect(res.body, `${metodo} ${ruta}`).toEqual({ statusCode: 403, message: 'Tu cuenta está desactivada. Reactívala o elimínala', code: 'CUENTA_DESACTIVADA' });
      }
    });

    it('la verificación de identidad (/didit/session y /didit/verify-status) exige ANTES la nueva aceptación: 403 REACEPTACION_BIOMETRICA_PENDIENTE', async () => {
      for (const ruta of ['/didit/session', '/didit/verify-status']) {
        const res = await post(ruta, { session_id: 's' });
        expect(res.status, ruta).toBe(403);
        expect(res.body.code, ruta).toBe('REACEPTACION_BIOMETRICA_PENDIENTE');
      }
      expect(didit.createSession).not.toHaveBeenCalled();
    });

    it('con la nueva aceptación posterior a la revocación, la verificación de identidad SÍ pasa', async () => {
      estados.estadoDe.mockResolvedValue(fila('desactivada', { biometriaRevocadaAt: REVOCADA, biometriaReaceptadaAt: REACEPTADA }));
      expect((await post('/didit/session')).status).toBe(200);
      expect(didit.createSession).toHaveBeenCalledWith('user-1');
      expect((await post('/didit/verify-status', { session_id: 's-1' })).status).toBe(200);
    });

    it('una aceptación ANTERIOR a la revocación no cuenta', async () => {
      estados.estadoDe.mockResolvedValue(fila('desactivada', { biometriaRevocadaAt: REVOCADA, biometriaReaceptadaAt: '2026-10-05T09:00:00.000Z' }));
      expect((await post('/didit/session')).status).toBe(403);
    });
  });

  describe('POST /cuenta/biometria/reaceptar', () => {
    beforeEach(async () => {
      await levantar();
      estados.estadoDe.mockResolvedValue(fila('desactivada', { biometriaRevocadaAt: REVOCADA }));
    });

    it('registra la reaceptación con la versión vigente que la persona vio', async () => {
      const res = await post('/cuenta/biometria/reaceptar', { version: '1.0' });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true });
      expect(cuenta.registrarReaceptacion).toHaveBeenCalledWith('user-1', '1.0');
    });

    it('con una versión que ya no es la vigente → 409 VERSION_NO_VIGENTE y no registra nada', async () => {
      const res = await post('/cuenta/biometria/reaceptar', { version: '0.9' });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('VERSION_NO_VIGENTE');
      expect(cuenta.registrarReaceptacion).not.toHaveBeenCalled();
    });

    it('sin versión o con una inválida → 400 en español; con campos de más → 400', async () => {
      expect((await post('/cuenta/biometria/reaceptar', {})).body.message).toBe('La versión no es válida');
      expect((await post('/cuenta/biometria/reaceptar', { version: 'x y' })).status).toBe(400);
      expect((await post('/cuenta/biometria/reaceptar', { version: '1.0', userId: 'otro' })).status).toBe(400);
    });

    it('con la cuenta activa, reaceptar responde 409 «Tu cuenta no está desactivada»', async () => {
      estados.estadoDe.mockResolvedValue(null);
      cuenta.registrarReaceptacion.mockResolvedValue(false);
      const res = await post('/cuenta/biometria/reaceptar', { version: '1.0' });
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Tu cuenta no está desactivada');
    });
  });

  describe('POST /cuenta/reactivar', () => {
    beforeEach(async () => {
      await levantar();
      estados.estadoDe.mockResolvedValue(fila('desactivada', { biometriaRevocadaAt: REVOCADA, biometriaReaceptadaAt: REACEPTADA }));
    });

    it('con la aceptación y la verificación posterior → 200 { estado: activa }', async () => {
      cuenta.reactivarCuenta.mockResolvedValue({ tipo: 'ok' });
      const res = await post('/cuenta/reactivar');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ estado: 'activa' });
    });

    it('sin verificación posterior → 409 REACTIVACION_INCOMPLETA «Verifica tu identidad…»', async () => {
      cuenta.reactivarCuenta.mockResolvedValue({ tipo: 'error', codigo: 'VERIFICACION_PENDIENTE' });
      const res = await post('/cuenta/reactivar');
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ statusCode: 409, message: 'Verifica tu identidad para reactivar tu cuenta', code: 'REACTIVACION_INCOMPLETA' });
    });

    it('sin la nueva aceptación → 403 REACEPTACION_BIOMETRICA_PENDIENTE', async () => {
      cuenta.reactivarCuenta.mockResolvedValue({ tipo: 'error', codigo: 'REACEPTACION_BIOMETRICA_PENDIENTE' });
      const res = await post('/cuenta/reactivar');
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('REACEPTACION_BIOMETRICA_PENDIENTE');
    });
  });

  it('una cuenta desactivada puede eliminarse (RF-75): DELETE /cuenta responde 200', async () => {
    await levantar();
    estados.estadoDe.mockResolvedValue(fila('desactivada', { biometriaRevocadaAt: REVOCADA }));
    cuenta.iniciarEliminacion.mockResolvedValue({ tipo: 'iniciada', solicitudId: 'sol-1' });
    cuenta.anonimizar.mockResolvedValue({ ok: true });
    const res = await request(app.getHttpServer()).delete('/cuenta').set('Authorization', `Bearer ${await token()}`);
    expect(res.status).toBe(200);
    expect(gateway.deleteUser).toHaveBeenCalledWith('user-1');
  });
});
