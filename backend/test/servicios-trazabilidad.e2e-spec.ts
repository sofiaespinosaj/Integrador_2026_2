import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { TrazabilidadRepositorio } from '../src/servicios/application/trazabilidad.repositorio.js';
import { Reloj } from '../src/servicios/domain/reloj.js';
import { ServiciosRepositorio } from '../src/servicios/domain/servicios.repositorio.js';
import { ServiciosGateway } from '../src/servicios/application/servicios.gateway.js';
import { VehiculosRepositorio } from '../src/vehiculos/domain/vehiculos.gateway.js';
import { CASOS_CUENTA_BLOQUEADA } from './cuenta-guard.helpers.js';
import { ACEPTO_TODO, crearApp, crearLlaves, emitirToken, estadoCuentaVacio, gatewayFalso, reposLegalFalsos } from './helpers.js';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const AJENO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const HORA = '2026-10-07T14:00:00.000Z';
const AHORA = '2026-10-07T20:15:00.000Z';

describe('HU09 GET /servicios/:id/trazabilidad (e2e)', () => {
  let app: INestApplication;
  let llave: CryptoKey;
  let estados: ReturnType<typeof estadoCuentaVacio>;
  let servicios: { buscarClientePorUsuario: ReturnType<typeof vi.fn> };
  let traza: { leerDelCliente: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    const llaves = await crearLlaves();
    llave = llaves.privateKey;
    estados = estadoCuentaVacio();
    servicios = {
      buscarClientePorUsuario: vi.fn(async (u: string) => (u === 'user-sin-perfil' ? null : { id: `cli-${u}`, identidadVerificada: true })),
    };
    // Solo «cli-user-1» es dueño de ID. Los tres eventos tienen la misma hora, así que el orden sale del desempate.
    traza = {
      leerDelCliente: vi.fn(async (servicioId: string, clienteId: string) =>
        servicioId === ID && clienteId === 'cli-user-1'
          ? {
              estado: 'en_camino_recogida',
              eventos: [
                { id: 'z', estado: 'en_camino_recogida', createdAt: HORA },
                { id: 'y', estado: 'conductor_asignado', createdAt: HORA },
                { id: 'x', estado: 'solicitado', createdAt: HORA },
              ],
            }
          : null,
      ),
    };
    app = await crearApp(
      gatewayFalso(),
      llaves.jwks,
      reposLegalFalsos({ 'user-1': ACEPTO_TODO, 'user-2': ACEPTO_TODO, 'user-sin-perfil': ACEPTO_TODO }),
      (b) =>
        b
          .overrideProvider(ServiciosGateway)
          .useValue({ getTiposLavado: vi.fn() })
          .overrideProvider(VehiculosRepositorio)
          .useValue({ listarPorUsuario: vi.fn() })
          .overrideProvider(ServiciosRepositorio)
          .useValue(servicios)
          .overrideProvider(TrazabilidadRepositorio)
          .useValue(traza)
          .overrideProvider(Reloj)
          .useValue({ ahora: () => new Date(AHORA) }),
      estados,
    );
  });
  afterEach(() => app.close());

  const pedir = async (role: Parameters<typeof emitirToken>[1] = 'cliente', sub = 'user-1', id = ID) =>
    request(app.getHttpServer()).get(`/servicios/${id}/trazabilidad`).set('Authorization', `Bearer ${await emitirToken(llave, role, sub)}`);

  it('sin sesión → 401', async () => {
    const res = await request(app.getHttpServer()).get(`/servicios/${ID}/trazabilidad`);
    expect(res.status).toBe(401);
    expect(traza.leerDelCliente).not.toHaveBeenCalled();
  });

  it.each(['conductor', 'admin'] as const)('un %s no usa esta ruta (es del cliente) → 403', async (role) => {
    const res = await pedir(role);
    expect(res.status).toBe(403);
    expect(traza.leerDelCliente).not.toHaveBeenCalled();
  });

  it('el id debe ser un uuid → 400', async () => {
    const res = await pedir('cliente', 'user-1', 'no-es-uuid');
    expect(res.status).toBe(400);
  });

  it('el dueño recibe los hitos ordenados y con la hora del servidor', async () => {
    const res = await pedir();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      servicioId: ID,
      estado: 'en_camino_recogida',
      generadoAt: AHORA,
      eventos: [
        { estado: 'solicitado', fechaHora: HORA },
        { estado: 'conductor_asignado', fechaHora: HORA },
        { estado: 'en_camino_recogida', fechaHora: HORA },
      ],
    });
  });

  it('contrato de claves: sin actor, rol, motivo, id de fila ni datos del conductor', async () => {
    const { body } = await pedir();
    expect(Object.keys(body).sort()).toEqual(['estado', 'eventos', 'generadoAt', 'servicioId']);
    for (const e of body.eventos) expect(Object.keys(e).sort()).toEqual(['estado', 'fechaHora']);
    expect(JSON.stringify(body)).not.toMatch(/actor|"rol"|motivo|cedula|telefono|licencia|conductor_id/i);
  });

  it('el servicio de otro cliente y el que no existe dan el mismo 404 (nunca 403)', async () => {
    const ajeno = await pedir('cliente', 'user-2');
    const inexistente = await pedir('cliente', 'user-1', AJENO);
    expect(ajeno.status).toBe(404);
    expect(inexistente.status).toBe(404);
    expect(ajeno.body.message).toBe(inexistente.body.message);
  });

  it('un cliente sin perfil → 403', async () => {
    const res = await pedir('cliente', 'user-sin-perfil');
    expect(res.status).toBe(403);
  });

  // EstadoCuentaGuard (HU33, fail-closed): ni el servicio ni el historial se consultan.
  describe('guards globales', () => {
    it.each(CASOS_CUENTA_BLOQUEADA.map((c) => [c.nombre, c] as const))(
      'cuenta %s → error de siempre y no se consulta nada',
      async (_nombre, caso) => {
        caso.preparar(estados.estadoDe);
        const res = await pedir();
        expect(res.status).toBe(caso.status);
        if (caso.code) expect(res.body.code).toBe(caso.code);
        expect(servicios.buscarClientePorUsuario).not.toHaveBeenCalled();
        expect(traza.leerDelCliente).not.toHaveBeenCalled();
      },
    );
  });
});
