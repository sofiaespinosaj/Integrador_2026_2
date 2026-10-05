import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { Reloj } from '../src/servicios/domain/reloj.js';
import { ServiciosGateway } from '../src/servicios/application/servicios.gateway.js';
import { VehiculosRepositorio } from '../src/vehiculos/domain/vehiculos.gateway.js';
import { ACEPTO_TODO, crearApp, crearLlaves, emitirToken, gatewayFalso, reposLegalFalsos } from './helpers.js';

const AHORA = '2026-10-06T19:10:03.412Z';

describe('HU06 GET /servicios/reglas (e2e)', () => {
  let llave: CryptoKey;
  let jwks: Awaited<ReturnType<typeof crearLlaves>>['jwks'];
  let app: INestApplication;

  beforeAll(async () => {
    ({ privateKey: llave, jwks } = await crearLlaves());
  });

  const crear = async (legal = reposLegalFalsos({ 'user-1': ACEPTO_TODO })) => {
    app = await crearApp(gatewayFalso(), jwks, legal, (builder) =>
      builder
        .overrideProvider(ServiciosGateway)
        .useValue({ getTiposLavado: vi.fn() })
        .overrideProvider(VehiculosRepositorio)
        .useValue({ listarPorUsuario: vi.fn() })
        .overrideProvider(Reloj)
        .useValue({ ahora: () => new Date(AHORA) }),
    );
  };

  beforeEach(() => crear());
  afterEach(() => app.close());

  const http = () => request(app.getHttpServer());
  const bearer = async (role: Parameters<typeof emitirToken>[1]) => `Bearer ${await emitirToken(llave, role)}`;

  it('200 con las reglas y la hora del servidor (forma exacta)', async () => {
    const res = await http().get('/servicios/reglas').set('Authorization', await bearer('cliente')).expect(200);
    expect(res.body).toEqual({
      ahoraUtc: AHORA,
      zonaHoraria: 'America/Bogota',
      utcOffsetMinutos: -300,
      plazoMinimoMinutos: 120,
      horizonteDias: 14,
      franjaMinutos: 30,
      diasHabiles: [1, 2, 3, 4, 5, 6],
      horario: { desde: '07:00', hasta: '17:00' },
      maxActivas: 3,
      direccion: { min: 5, max: 200 },
      indicacionesMax: 500,
    });
  });

  it('401 sin token', async () => {
    await http().get('/servicios/reglas').expect(401);
  });

  it.each(['conductor', 'admin'] as const)('403 para el rol %s', async (rol) => {
    const res = await http().get('/servicios/reglas').set('Authorization', await bearer(rol)).expect(403);
    expect(res.body).toEqual({ statusCode: 403, message: 'No tienes permiso para esta acción' });
  });

  it('403 si la cuenta aún no tiene rol', async () => {
    const res = await http().get('/servicios/reglas').set('Authorization', await bearer(null)).expect(403);
    expect(res.body).toEqual({ statusCode: 403, message: 'Completa tu registro para continuar' });
  });

  it('403 con políticas pendientes', async () => {
    await app.close();
    await crear(reposLegalFalsos());
    const res = await http().get('/servicios/reglas').set('Authorization', await bearer('cliente')).expect(403);
    expect(res.body).toEqual({ statusCode: 403, message: 'Debes aceptar la nueva versión de nuestras políticas' });
  });
});
