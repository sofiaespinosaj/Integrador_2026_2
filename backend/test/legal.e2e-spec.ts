import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { DiditApiClient } from '../src/didit/infrastructure/didit-api.client.js';
import type { Documento, TipoDocumento } from '../src/legal/domain/documento.js';
import { OCRGateway } from '../src/ocr/domain/ocr.gateway.js';
import { ACEPTO_TODO, crearApp, crearLlaves, emitirToken, gatewayFalso, reposLegalFalsos, SERVICIO, VIGENTES } from './helpers.js';

describe('HU32 legal y aceptaciones (e2e)', () => {
  let llave: CryptoKey;
  let jwks: Awaited<ReturnType<typeof crearLlaves>>['jwks'];
  let repos: ReturnType<typeof reposLegalFalsos>;
  let app: INestApplication;

  beforeAll(async () => {
    ({ privateKey: llave, jwks } = await crearLlaves());
  });

  beforeEach(async () => {
    repos = reposLegalFalsos();
    app = await crearApp(gatewayFalso(), jwks, repos);
  });
  afterEach(() => app.close());

  const http = () => request(app.getHttpServer());
  const bearer = async (role: Parameters<typeof emitirToken>[1]) => `Bearer ${await emitirToken(llave, role)}`;

  describe('documentos públicos (CA-11)', () => {
    it('GET /legal sin token lista los vigentes', async () => {
      const res = await http().get('/legal').expect(200);
      expect(res.body.map((d: Documento) => d.slug)).toEqual(VIGENTES.map((d) => d.slug));
    });

    it('GET /legal/:documento sin token devuelve texto, versión y vigencia', async () => {
      const res = await http().get('/legal/politica-servicio-cancelacion').expect(200);
      expect(res.body).toEqual(SERVICIO);
    });

    it('404 con un documento inexistente', async () => {
      const res = await http().get('/legal/no-existe').expect(404);
      expect(res.body).toEqual({ statusCode: 404, message: 'No encontramos ese documento' });
    });
  });

  describe('contrato HU28 (CA-16)', () => {
    it('estado → aceptar → estado', async () => {
      const auth = await bearer('cliente');

      const antes = await http().get('/aceptaciones/estado?tipo=servicio').set('Authorization', auth).expect(200);
      expect(antes.body).toEqual({ aceptada: false, versionVigente: '1.0', versionAceptada: null, aceptadoAt: null });

      const aceptar = await http().post('/aceptaciones').set('Authorization', auth).send({ tipo: 'servicio' }).expect(201);
      expect(aceptar.body).toEqual({ tipo: 'servicio', version: '1.0', aceptadoAt: '2026-10-01T15:04:05.000Z' });
      expect(repos.aceptaciones.registrar).toHaveBeenCalledWith(expect.any(String), 'user-1', 'servicio', '1.0');

      const despues = await http().get('/aceptaciones/estado?tipo=servicio').set('Authorization', auth).expect(200);
      expect(despues.body).toEqual({ aceptada: true, versionVigente: '1.0', versionAceptada: '1.0', aceptadoAt: '2026-10-01T15:04:05.000Z' });
    });

    it('aceptar dos veces no duplica (RF-33)', async () => {
      const auth = await bearer('cliente');
      await http().post('/aceptaciones').set('Authorization', auth).send({ tipo: 'servicio' }).expect(201);
      await http().post('/aceptaciones').set('Authorization', auth).send({ tipo: 'servicio' }).expect(201);
      expect(repos.filas.get('user-1')).toHaveLength(1);
    });
  });

  describe('POST /aceptaciones con la versión que la persona vio (HU28, RF-27 y RF-28)', () => {
    const aceptar = async (cuerpo: object) =>
      http().post('/aceptaciones').set('Authorization', await bearer('cliente')).send(cuerpo);

    it('con la versión vigente → 201 y se registra la vigente', async () => {
      const res = await aceptar({ tipo: 'servicio', version: '1.0' });
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ tipo: 'servicio', version: '1.0', aceptadoAt: '2026-10-01T15:04:05.000Z' });
      expect(repos.aceptaciones.registrar).toHaveBeenCalledWith(expect.any(String), 'user-1', 'servicio', '1.0');
    });

    it('con una versión que NO es la vigente → 409 con el cuerpo exacto y sin fila nueva', async () => {
      const res = await aceptar({ tipo: 'servicio', version: '0.9' });
      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        statusCode: 409,
        message: 'La versión que viste ya no es la vigente. Léela de nuevo y acéptala',
        code: 'VERSION_NO_VIGENTE',
      });
      expect(repos.aceptaciones.registrar).not.toHaveBeenCalled();
      expect(repos.filas.get('user-1') ?? []).toHaveLength(0);
    });

    it.each(['servicio', 'terminos', 'privacidad'] as const)(
      'SIN versión (los flujos de siempre) → 201 y registra la vigente de %s, igual que antes',
      async (tipo) => {
        const vigente = VIGENTES.find((d) => d.tipo === tipo)!.version;
        const res = await aceptar({ tipo });
        expect(res.status).toBe(201);
        expect(res.body).toEqual({ tipo, version: vigente, aceptadoAt: '2026-10-01T15:04:05.000Z' });
        expect(repos.aceptaciones.registrar).toHaveBeenCalledWith(expect.any(String), 'user-1', tipo, vigente);
      },
    );

    it('la re-aceptación de varios documentos (como aceptar-politicas.tsx), sin versión, sigue igual', async () => {
      for (const tipo of ['terminos', 'privacidad'] as const) {
        await aceptar({ tipo }).then((r) => expect(r.status).toBe(201));
      }
      const pendientes = await http().get('/aceptaciones/pendientes').set('Authorization', await bearer('cliente')).expect(200);
      expect(pendientes.body).toEqual([]);
    });

    it('un tipo que no aplica al rol sigue dando 400, con o sin versión', async () => {
      const res = await aceptar({ tipo: 'terminos_conductor', version: '1.0' });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ statusCode: 400, message: 'Ese documento no aplica para tu cuenta' });
    });
  });

  describe('re-aceptación no incluye servicio (CA-17)', () => {
    it('cliente con terminos y privacidad vigentes y sin servicio: sin pendientes', async () => {
      const auth = await bearer('cliente');
      await http().post('/aceptaciones').set('Authorization', auth).send({ tipo: 'terminos' }).expect(201);
      await http().post('/aceptaciones').set('Authorization', auth).send({ tipo: 'privacidad' }).expect(201);
      const res = await http().get('/aceptaciones/pendientes').set('Authorization', auth).expect(200);
      expect(res.body).toEqual([]);
    });

    it('cliente sin aceptaciones: pendientes terminos y privacidad', async () => {
      const res = await http().get('/aceptaciones/pendientes').set('Authorization', await bearer('cliente')).expect(200);
      expect(res.body.map((p: { tipo: string }) => p.tipo)).toEqual(['terminos', 'privacidad']);
    });
  });

  describe('tipos no permitidos (CA-18, RF-31, RF-32)', () => {
    it.each([
      ['tipo de otro rol', { tipo: 'terminos_conductor' }, 'Ese documento no aplica para tu cuenta'],
      ['aviso, que no se acepta', { tipo: 'aviso' }, 'Ese documento no aplica para tu cuenta'],
      ['tipo inexistente', { tipo: 'nada' }, 'El tipo de documento no existe'],
      ['sin tipo', {}, 'El tipo de documento no existe'],
      // HU28: `version` ahora es un campo permitido pero opcional; con formato inválido sigue siendo 400.
      ['versión con formato inválido', { tipo: 'servicio', version: '1 0;' }, 'La versión no es válida'],
      ['versión que no es texto', { tipo: 'servicio', version: 9 }, 'La versión no es válida'],
    ])('POST 400 con %s, sin registrar nada', async (_caso, cuerpo, mensaje) => {
      const res = await http().post('/aceptaciones').set('Authorization', await bearer('cliente')).send(cuerpo).expect(400);
      expect(res.body).toEqual({ statusCode: 400, message: mensaje });
      expect(repos.aceptaciones.registrar).not.toHaveBeenCalled();
    });

    it('GET estado sigue sin aceptar un `version` en la consulta (campo no permitido)', async () => {
      const res = await http().get('/aceptaciones/estado?tipo=servicio&version=1.0').set('Authorization', await bearer('cliente')).expect(400);
      expect(res.body).toEqual({ statusCode: 400, message: 'El campo "version" no está permitido' });
    });

    it('GET estado 400 con un tipo de otro rol', async () => {
      await http().get('/aceptaciones/estado?tipo=servicio').set('Authorization', await bearer('conductor')).expect(400);
    });
  });

  describe('acceso', () => {
    it.each([
      ['get', '/aceptaciones/estado?tipo=servicio'],
      ['get', '/aceptaciones/pendientes'],
      ['post', '/aceptaciones'],
    ] as const)('401 sin token en %s %s', async (metodo, ruta) => {
      await http()[metodo](ruta).expect(401);
    });

    it('403 sin rol', async () => {
      await http().get('/aceptaciones/pendientes').set('Authorization', await bearer(null)).expect(403);
    });
  });

  describe('autorización biométrica en Didit y OCR (RF-16, CA-06)', () => {
    const BIOMETRIA: Documento = {
      tipo: 'biometria',
      slug: 'autorizacion-biometricos',
      titulo: 'Autorización biométricos',
      version: '1.0',
      vigenteDesde: '2026-10-01',
    };
    const PNG = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    let crearSesion: ReturnType<typeof vi.spyOn>;
    let extraer: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      // Al día con los documentos del registro, para que solo actúe la autorización biométrica.
      repos.filas.set('user-1', [...ACEPTO_TODO]);
      repos.documentos.vigentePorTipo.mockImplementation(async (tipo: TipoDocumento) =>
        tipo === 'biometria' ? BIOMETRIA : (VIGENTES.find((d) => d.tipo === tipo) ?? null),
      );
      crearSesion = vi
        .spyOn(app.get(DiditApiClient), 'createSession')
        .mockResolvedValue({ session_id: 'sess_e2e', url: 'https://verify.didit.me/x' } as never);
      extraer = vi
        .spyOn(app.get(OCRGateway), 'extractFromImage')
        .mockResolvedValue({ success: true, message: 'ok', data: null } as never);
    });

    const ocr = () => http().post('/ocr/process-id').attach('file', PNG, { filename: 'c.png', contentType: 'image/png' });
    const MSG = 'Debes autorizar el tratamiento de tus datos biométricos antes de verificar tu identidad';

    it('sin autorización: 403 y no se contacta a Didit ni al OCR', async () => {
      const auth = await bearer('cliente');
      const didit = await http().post('/didit/session').set('Authorization', auth).expect(403);
      expect(didit.body).toEqual({ statusCode: 403, message: MSG });
      await http().post('/didit/verify-status').set('Authorization', auth).send({ session_id: 'x' }).expect(403);
      const res = await ocr().set('Authorization', auth).expect(403);
      expect(res.body).toEqual({ statusCode: 403, message: MSG });
      expect(crearSesion).not.toHaveBeenCalled();
      expect(extraer).not.toHaveBeenCalled();
    });

    it('el OCR ya no es público: 401 sin token', async () => {
      await ocr().expect(401);
      expect(extraer).not.toHaveBeenCalled();
    });

    it('con la autorización vigente: Didit y el OCR funcionan', async () => {
      const auth = await bearer('conductor');
      await http().post('/aceptaciones').set('Authorization', auth).send({ tipo: 'biometria' }).expect(201);
      const sesion = await http().post('/didit/session').set('Authorization', auth).expect(200);
      expect(sesion.body.session_id).toBe('sess_e2e');
      await ocr().set('Authorization', auth).expect(200);
      expect(crearSesion).toHaveBeenCalledWith('user-1');
      expect(extraer).toHaveBeenCalledTimes(1);
    });

    it('una autorización de una versión anterior no sirve', async () => {
      repos.filas.set('user-1', [...ACEPTO_TODO, { tipo: 'biometria', version: '0.9', aceptadoAt: '2026-01-01T00:00:00.000Z' }]);
      await http().post('/didit/session').set('Authorization', await bearer('cliente')).expect(403);
      expect(crearSesion).not.toHaveBeenCalled();
    });
  });
});
