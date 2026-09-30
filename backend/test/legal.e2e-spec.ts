import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import type { Aceptacion, Documento, DocumentoConContenido, TipoDocumento } from '../src/legal/domain/documento.js';
import { crearApp, crearLlaves, emitirToken, gatewayFalso } from './helpers.js';

const SERVICIO: DocumentoConContenido = {
  tipo: 'servicio',
  slug: 'politica-servicio-cancelacion',
  titulo: 'Política de servicio y cancelación',
  version: '1.0',
  vigenteDesde: '2026-10-01',
  contenido: '# Política de servicio y cancelación',
};

const VIGENTES: Documento[] = [
  { tipo: 'terminos', slug: 'terminos-clientes', titulo: 'Términos', version: '2.0', vigenteDesde: '2026-10-01' },
  { tipo: 'privacidad', slug: 'politica-tratamiento-datos', titulo: 'Privacidad', version: '2.0', vigenteDesde: '2026-10-01' },
  SERVICIO,
];

// Repositorios en memoria: las aceptaciones se guardan por usuario, sin duplicar (tipo, versión).
function reposLegal() {
  const filas = new Map<string, Aceptacion[]>();
  const documentos = {
    vigentes: vi.fn(async () => VIGENTES.map(({ tipo, slug, titulo, version, vigenteDesde }) => ({ tipo, slug, titulo, version, vigenteDesde }))),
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

describe('HU32 legal y aceptaciones (e2e)', () => {
  let llave: CryptoKey;
  let jwks: Awaited<ReturnType<typeof crearLlaves>>['jwks'];
  let repos: ReturnType<typeof reposLegal>;
  let app: INestApplication;

  beforeAll(async () => {
    ({ privateKey: llave, jwks } = await crearLlaves());
  });

  beforeEach(async () => {
    repos = reposLegal();
    app = await crearApp(gatewayFalso(), jwks, repos);
  });
  afterEach(() => app.close());

  const http = () => request(app.getHttpServer());
  const bearer = async (role: Parameters<typeof emitirToken>[1]) => `Bearer ${await emitirToken(llave, role)}`;

  describe('documentos públicos (CA-11)', () => {
    it('GET /legal sin token lista los vigentes', async () => {
      const res = await http().get('/legal').expect(200);
      expect(res.body.map((d: Documento) => d.slug)).toEqual([
        'terminos-clientes',
        'politica-tratamiento-datos',
        'politica-servicio-cancelacion',
      ]);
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
      expect(antes.body).toEqual({ aceptada: false, versionVigente: '1.0', versionAceptada: null });

      const aceptar = await http().post('/aceptaciones').set('Authorization', auth).send({ tipo: 'servicio' }).expect(201);
      expect(aceptar.body).toEqual({ tipo: 'servicio', version: '1.0', aceptadoAt: '2026-10-01T15:04:05.000Z' });
      expect(repos.aceptaciones.registrar).toHaveBeenCalledWith(expect.any(String), 'user-1', 'servicio', '1.0');

      const despues = await http().get('/aceptaciones/estado?tipo=servicio').set('Authorization', auth).expect(200);
      expect(despues.body).toEqual({ aceptada: true, versionVigente: '1.0', versionAceptada: '1.0' });
    });

    it('aceptar dos veces no duplica (RF-33)', async () => {
      const auth = await bearer('cliente');
      await http().post('/aceptaciones').set('Authorization', auth).send({ tipo: 'servicio' }).expect(201);
      await http().post('/aceptaciones').set('Authorization', auth).send({ tipo: 'servicio' }).expect(201);
      expect(repos.filas.get('user-1')).toHaveLength(1);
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
      ['versión en el cuerpo', { tipo: 'servicio', version: '9.9' }, 'El campo "version" no está permitido'],
    ])('POST 400 con %s, sin registrar nada', async (_caso, cuerpo, mensaje) => {
      const res = await http().post('/aceptaciones').set('Authorization', await bearer('cliente')).send(cuerpo).expect(400);
      expect(res.body).toEqual({ statusCode: 400, message: mensaje });
      expect(repos.aceptaciones.registrar).not.toHaveBeenCalled();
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
});
