import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { TrazabilidadRepositorio } from '../src/servicios/application/trazabilidad.repositorio.js';
import { ServiciosGateway } from '../src/servicios/application/servicios.gateway.js';
import { Reloj } from '../src/servicios/domain/reloj.js';
import { VehiculosRepositorio } from '../src/vehiculos/domain/vehiculos.gateway.js';
import { CASOS_CUENTA_BLOQUEADA } from './cuenta-guard.helpers.js';
import { ACEPTO_TODO, crearApp, crearLlaves, emitirToken, estadoCuentaVacio, gatewayFalso, reposLegalFalsos } from './helpers.js';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const HORA = '2026-10-07T14:00:00.000Z';
const AHORA = '2026-10-07T20:15:00.000Z';

describe('HU09 GET /admin/servicios/:id/trazabilidad (e2e)', () => {
  let app: INestApplication;
  let llave: CryptoKey;
  let estados: ReturnType<typeof estadoCuentaVacio>;
  let traza: { leerParaAdmin: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    const llaves = await crearLlaves();
    llave = llaves.privateKey;
    estados = estadoCuentaVacio();
    traza = {
      leerParaAdmin: vi.fn(async (id: string) =>
        id === ID
          ? {
              estado: 'en_camino_recogida',
              eventos: [
                { id: 'z', estado: 'en_camino_recogida', createdAt: HORA, actor: 'user-cond', rol: 'conductor', motivo: null },
                { id: 'y', estado: 'conductor_asignado', createdAt: HORA, actor: 'user-1', rol: 'admin', motivo: 'Asignación de prueba' },
                { id: 'x', estado: 'solicitado', createdAt: HORA, actor: null, rol: null, motivo: null },
              ],
            }
          : null,
      ),
    };
    app = await crearApp(
      gatewayFalso(),
      llaves.jwks,
      reposLegalFalsos({ 'user-1': ACEPTO_TODO, 'user-2': ACEPTO_TODO }),
      (b) =>
        b
          .overrideProvider(ServiciosGateway)
          .useValue({ getTiposLavado: vi.fn() })
          .overrideProvider(VehiculosRepositorio)
          .useValue({ listarPorUsuario: vi.fn() })
          .overrideProvider(TrazabilidadRepositorio)
          .useValue(traza)
          .overrideProvider(Reloj)
          .useValue({ ahora: () => new Date(AHORA) }),
      estados,
    );
  });
  afterEach(() => app.close());

  const pedir = async (role: Parameters<typeof emitirToken>[1] = 'admin', id = ID) =>
    request(app.getHttpServer()).get(`/admin/servicios/${id}/trazabilidad`).set('Authorization', `Bearer ${await emitirToken(llave, role, 'user-1')}`);

  it('sin sesión → 401', async () => {
    const res = await request(app.getHttpServer()).get(`/admin/servicios/${ID}/trazabilidad`);
    expect(res.status).toBe(401);
    expect(traza.leerParaAdmin).not.toHaveBeenCalled();
  });

  it.each(['cliente', 'conductor', null] as const)('un rol «%s» → 403 y no se consulta nada', async (role) => {
    const res = await pedir(role);
    expect(res.status).toBe(403);
    expect(traza.leerParaAdmin).not.toHaveBeenCalled();
  });

  it('el id debe ser un uuid → 400', async () => {
    const res = await pedir('admin', 'no-es-uuid');
    expect(res.status).toBe(400);
  });

  it('un admin ve los hitos ordenados con actor, rol y motivo', async () => {
    const res = await pedir();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      servicioId: ID,
      estado: 'en_camino_recogida',
      generadoAt: AHORA,
      eventos: [
        { estado: 'solicitado', fechaHora: HORA, actor: null, motivo: null },
        { estado: 'conductor_asignado', fechaHora: HORA, actor: { id: 'user-1', rol: 'admin' }, motivo: 'Asignación de prueba' },
        { estado: 'en_camino_recogida', fechaHora: HORA, actor: { id: 'user-cond', rol: 'conductor' }, motivo: null },
      ],
    });
  });

  it('contrato de claves: distinto del cliente, sin id de fila ni cédula, teléfono o licencia', async () => {
    const { body } = await pedir();
    expect(Object.keys(body).sort()).toEqual(['estado', 'eventos', 'generadoAt', 'servicioId']);
    for (const e of body.eventos) expect(Object.keys(e).sort()).toEqual(['actor', 'estado', 'fechaHora', 'motivo']);
    expect(JSON.stringify(body)).not.toMatch(/cedula|telefono|licencia|"id":"[xyz]"/i);
  });

  it('un servicio que no existe → 404', async () => {
    const res = await pedir('admin', INEXISTENTE);
    expect(res.status).toBe(404);
  });

  // EstadoCuentaGuard (HU33, fail-closed): una cuenta de admin que no está activa no consulta nada.
  describe('guards globales', () => {
    it.each(CASOS_CUENTA_BLOQUEADA.map((c) => [c.nombre, c] as const))(
      'admin con la cuenta %s → error de siempre y no se consulta nada',
      async (_nombre, caso) => {
        caso.preparar(estados.estadoDe);
        const res = await pedir('admin');
        expect(res.status).toBe(caso.status);
        if (caso.code) expect(res.body.code).toBe(caso.code);
        expect(traza.leerParaAdmin).not.toHaveBeenCalled();
      },
    );
  });
});
