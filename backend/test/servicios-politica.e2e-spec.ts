import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { CancelacionRepositorio } from '../src/servicios/application/cancelacion.repositorio.js';
import { NotificadorCancelacion } from '../src/servicios/application/notificador-cancelacion.js';
import { ServiciosGateway } from '../src/servicios/application/servicios.gateway.js';
import { Reloj } from '../src/servicios/domain/reloj.js';
import type { DatosNuevoServicio, ServicioGuardado } from '../src/servicios/domain/servicio.js';
import { ServiciosRepositorio } from '../src/servicios/domain/servicios.repositorio.js';
import { VehiculosRepositorio } from '../src/vehiculos/domain/vehiculos.gateway.js';
import {
  ACEPTO_TODO,
  crearApp,
  crearLlaves,
  emitirToken,
  gatewayFalso,
  reposLegalFalsos,
  SERVICIO,
  VIGENTES,
} from './helpers.js';
import {
  AHORA,
  cancelacionEnMemoria,
  HORA_NUEVA_VALIDA,
  MS_HORA,
  notificadorFalso,
  repositorioDetalleEnMemoria,
} from './servicios-detalle.helpers.js';

// HU28: la puerta de aceptación de la política de servicio en POST /servicios, y lo que NO debe exigirla.
// «Ahora» = martes 14:10 en Colombia; la franja del miércoles 07:00 es válida.
const HORA_VALIDA = '2026-10-07T12:00:00.000Z';
const TIPO_ACTIVO = '622b0ea0-ee12-421c-8f54-bb1ee48dc6ca';
const VEHICULO_1 = '11111111-1111-4111-8111-111111111111';

const MSG_PENDIENTE = 'Debes aceptar la política de servicio y cancelación';
const CUERPO_PENDIENTE = { statusCode: 403, message: MSG_PENDIENTE, code: 'POLITICA_SERVICIO_PENDIENTE' };

const SIN_SERVICIO = ACEPTO_TODO.filter((a) => a.tipo !== 'servicio');

const cuerpo = (parcial: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  tipoLavadoId: TIPO_ACTIVO,
  vehiculoId: VEHICULO_1,
  direccion: 'Cra 23 # 45-12, torre 2',
  latitud: 5.0703,
  longitud: -75.5138,
  fechaHoraRecogida: HORA_VALIDA,
  indicacionesAcceso: 'Llaves en portería',
  ...parcial,
});

// Repositorio en memoria: crea servicios (como la base) y trae los métodos de lista, detalle, editar y cancelar.
function repositorio() {
  const creados = new Map<string, ServicioGuardado>();
  const detalle = repositorioDetalleEnMemoria();
  const repo = {
    ...detalle.repo,
    buscarPorId: vi.fn(async (id: string) => creados.get(id) ?? null),
    vehiculoEsDelCliente: vi.fn(async () => true),
    tipoLavadoActivo: vi.fn(async () => true),
    contarActivas: vi.fn(async () => 0),
    crear: vi.fn(async (datos: DatosNuevoServicio): Promise<ServicioGuardado> => {
      const s: ServicioGuardado = {
        id: datos.id,
        estado: 'solicitado',
        clienteId: datos.clienteId,
        tipoLavado: { id: datos.tipoLavadoId, nombre: 'Estándar' },
        precio: 45000,
        vehiculoId: datos.vehiculoId,
        direccion: datos.direccion,
        latitud: datos.latitud,
        longitud: datos.longitud,
        fechaHoraRecogida: datos.fechaHoraRecogida,
        indicacionesAcceso: datos.indicacionesAcceso,
        creadoAt: AHORA,
      };
      creados.set(datos.id, s);
      return s;
    }),
  };
  return { repo, detalle, creados };
}

describe('HU28 puerta de aceptación de la política de servicio (e2e)', () => {
  let app: INestApplication;
  let llave: CryptoKey;
  let jwks: Awaited<ReturnType<typeof crearLlaves>>['jwks'];
  let mem: ReturnType<typeof repositorio>;
  let legal: ReturnType<typeof reposLegalFalsos>;

  beforeAll(async () => {
    ({ privateKey: llave, jwks } = await crearLlaves());
  });

  const iniciar = async (iniciales: Parameters<typeof reposLegalFalsos>[0]) => {
    mem = repositorio();
    legal = reposLegalFalsos(iniciales);
    app = await crearApp(gatewayFalso(), jwks, legal, (builder) =>
      builder
        .overrideProvider(ServiciosGateway)
        .useValue({ getTiposLavado: vi.fn().mockResolvedValue([]) })
        .overrideProvider(VehiculosRepositorio)
        .useValue({ listarPorUsuario: vi.fn().mockResolvedValue([]) })
        .overrideProvider(ServiciosRepositorio)
        .useValue(mem.repo)
        // HU29: la cancelación pasa por la base; aquí se simula (nunca llega a Supabase).
        .overrideProvider(CancelacionRepositorio)
        .useValue(cancelacionEnMemoria(mem.detalle))
        .overrideProvider(NotificadorCancelacion)
        .useValue(notificadorFalso())
        .overrideProvider(Reloj)
        .useValue({ ahora: () => new Date(AHORA) }),
    );
  };
  // Por defecto: el cliente aceptó todo MENOS la política de servicio.
  beforeEach(() => iniciar({ 'user-1': SIN_SERVICIO, 'user-3': ACEPTO_TODO }));
  afterEach(() => app.close());

  type Metodo = 'get' | 'post' | 'patch';
  const pedir = async (
    metodo: Metodo,
    ruta: string,
    opciones: { rol?: Parameters<typeof emitirToken>[1]; sub?: string; cuerpo?: object; sinToken?: boolean } = {},
  ) => {
    const { rol = 'cliente', sub = 'user-1', cuerpo: body, sinToken } = opciones;
    let peticion = request(app.getHttpServer())[metodo](ruta);
    if (!sinToken) peticion = peticion.set('Authorization', `Bearer ${await emitirToken(llave, rol, sub)}`);
    return body ? peticion.send(body) : peticion;
  };

  // Cambia la versión vigente de la política de servicio (el documento vigente pasa a otra versión).
  const publicarVersion = (version: string) =>
    legal.documentos.vigentePorTipo.mockImplementation(async (tipo) =>
      tipo === 'servicio' ? { ...SERVICIO, version, contenido: undefined } : (VIGENTES.find((d) => d.tipo === tipo) ?? null),
    );

  describe('crear exige la aceptación de la versión vigente (RF-10)', () => {
    it('sin aceptación → 403 con el cuerpo EXACTO {statusCode, message, code} y no se crea nada', async () => {
      const res = await pedir('post', '/servicios', { cuerpo: cuerpo() });
      expect(res.status).toBe(403);
      expect(res.body).toEqual(CUERPO_PENDIENTE);
      expect(mem.repo.crear).not.toHaveBeenCalled();
      expect(mem.repo.buscarPorId).not.toHaveBeenCalled();
    });

    it('con la aceptación vigente → 201, y el reintento idempotente → 200 con el mismo servicio (RF-11)', async () => {
      await iniciar({ 'user-1': ACEPTO_TODO });
      const body = cuerpo();
      const primera = await pedir('post', '/servicios', { cuerpo: body });
      expect(primera.status).toBe(201);
      const segunda = await pedir('post', '/servicios', { cuerpo: body });
      expect(segunda.status).toBe(200);
      expect(segunda.body.id).toBe(primera.body.id);
      expect(mem.repo.crear).toHaveBeenCalledTimes(1);
    });

    it('acepta por la API (POST /aceptaciones) y luego crea', async () => {
      const aceptar = await pedir('post', '/aceptaciones', { cuerpo: { tipo: 'servicio', version: '1.0' } });
      expect(aceptar.status).toBe(201);
      expect(aceptar.body).toMatchObject({ tipo: 'servicio', version: '1.0' });
      expect((await pedir('post', '/servicios', { cuerpo: cuerpo() })).status).toBe(201);
    });

    it('sin versión vigente del documento → 403 igual y no se crea nada (RF-16)', async () => {
      await iniciar({ 'user-1': ACEPTO_TODO });
      legal.documentos.vigentePorTipo.mockImplementation(async (tipo) =>
        tipo === 'servicio' ? null : (VIGENTES.find((d) => d.tipo === tipo) ?? null),
      );
      const res = await pedir('post', '/servicios', { cuerpo: cuerpo() });
      expect(res.status).toBe(403);
      expect(res.body).toEqual(CUERPO_PENDIENTE);
      expect(mem.repo.crear).not.toHaveBeenCalled();
    });
  });

  describe('cambio de versión (RF-13)', () => {
    it('aceptó la 1.0 y la política pasa a la 1.1 → 403; tras aceptar la 1.1 → 201; sin pedir nada al iniciar sesión', async () => {
      await iniciar({ 'user-1': ACEPTO_TODO });
      publicarVersion('1.1');

      const rechazada = await pedir('post', '/servicios', { cuerpo: cuerpo() });
      expect(rechazada.status).toBe(403);
      expect(rechazada.body).toEqual(CUERPO_PENDIENTE);

      // La re-aceptación por cambio de versión NO bloquea otras rutas (no entra en «políticas pendientes» del registro).
      expect((await pedir('get', '/aceptaciones/pendientes')).body).toEqual([]);
      expect((await pedir('get', '/aceptaciones/estado?tipo=servicio')).body).toMatchObject({
        aceptada: false,
        versionVigente: '1.1',
        versionAceptada: '1.0',
        aceptadoAt: null,
      });

      expect((await pedir('post', '/aceptaciones', { cuerpo: { tipo: 'servicio', version: '1.1' } })).status).toBe(201);
      expect((await pedir('post', '/servicios', { cuerpo: cuerpo() })).status).toBe(201);
    });

    it('la versión que se mostró ya no es la vigente → 409 con código, sin registrar nada (RF-28)', async () => {
      publicarVersion('1.1');
      const res = await pedir('post', '/aceptaciones', { cuerpo: { tipo: 'servicio', version: '1.0' } });
      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        statusCode: 409,
        message: 'La versión que viste ya no es la vigente. Léela de nuevo y acéptala',
        code: 'VERSION_NO_VIGENTE',
      });
      expect(legal.aceptaciones.registrar).not.toHaveBeenCalled();
    });

    it('el reintento con el MISMO id tras aceptar devuelve el servicio ya creado, sin duplicar (RF-20)', async () => {
      await iniciar({ 'user-1': ACEPTO_TODO });
      const body = cuerpo();
      expect((await pedir('post', '/servicios', { cuerpo: body })).status).toBe(201); // la respuesta "se pierde"
      publicarVersion('1.1');
      expect((await pedir('post', '/servicios', { cuerpo: body })).status).toBe(403); // la política cambió
      await pedir('post', '/aceptaciones', { cuerpo: { tipo: 'servicio', version: '1.1' } });
      const reintento = await pedir('post', '/servicios', { cuerpo: body }); // la app conserva el id
      expect(reintento.status).toBe(200);
      expect(reintento.body.id).toBe(body.id);
      expect(mem.repo.crear).toHaveBeenCalledTimes(1);
    });
  });

  describe('editar, consultar y cancelar NO exigen la aceptación (RF-14)', () => {
    const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    beforeEach(() => {
      mem.detalle.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
    });

    it('GET /servicios, GET /servicios/:id, PATCH y POST …/cancelar funcionan sin la aceptación', async () => {
      expect((await pedir('get', '/servicios')).status).toBe(200);
      expect((await pedir('get', `/servicios/${ID}`)).status).toBe(200);
      expect((await pedir('patch', `/servicios/${ID}`, { cuerpo: { fechaHoraRecogida: HORA_NUEVA_VALIDA } })).status).toBe(200);
      const cancelar = await pedir('post', `/servicios/${ID}/cancelar`);
      expect(cancelar.status).toBe(200);
      expect(cancelar.body.estado).toBe('cancelado');
    });

    it('reglas, catálogo y vehículos tampoco la exigen', async () => {
      for (const ruta of ['/servicios/reglas', '/servicios/catalogo', '/servicios/vehiculos']) {
        const res = await pedir('get', ruta);
        expect(res.status, ruta).toBe(200);
      }
    });

    it('con la política en otra versión, siguen funcionando', async () => {
      publicarVersion('2.0');
      expect((await pedir('get', `/servicios/${ID}`)).status).toBe(200);
      expect((await pedir('post', `/servicios/${ID}/cancelar`)).status).toBe(200);
    });

    it('un servicio creado antes de la HU28 (sin aceptación registrada) sigue visible, editable y cancelable', async () => {
      expect((await pedir('get', '/servicios')).body.map((s: { id: string }) => s.id)).toContain(ID);
      expect((await pedir('patch', `/servicios/${ID}`, { cuerpo: { indicacionesAcceso: 'Timbre' } })).status).toBe(200);
    });
  });

  describe('los demás controles de acceso se conservan y no se confunden con el de aceptación (RF-15)', () => {
    it.each(['conductor', 'admin'] as const)('403 de rol para %s (sin código)', async (rol) => {
      const res = await pedir('post', '/servicios', { rol, cuerpo: cuerpo() });
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'No tienes permiso para esta acción' });
      expect(mem.repo.crear).not.toHaveBeenCalled();
    });

    it('403 sin rol (sin código)', async () => {
      const res = await pedir('post', '/servicios', { rol: null, cuerpo: cuerpo() });
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'Completa tu registro para continuar' });
    });

    it('401 sin sesión', async () => {
      const res = await pedir('post', '/servicios', { sinToken: true, cuerpo: cuerpo() });
      expect(res.status).toBe(401);
      expect(res.body).not.toHaveProperty('code');
    });

    it('403 de «nueva versión de nuestras políticas» (documentos del registro pendientes), sin código', async () => {
      await iniciar({});
      const res = await pedir('post', '/servicios', { cuerpo: cuerpo() });
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'Debes aceptar la nueva versión de nuestras políticas' });
    });

    it('403 de identidad sin verificar, con la política aceptada (sin código)', async () => {
      const res = await pedir('post', '/servicios', { sub: 'user-3', cuerpo: cuerpo() });
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'Verifica tu identidad para solicitar un servicio' });
      expect(mem.repo.crear).not.toHaveBeenCalled();
    });

    it('un cliente que NO aceptó la política y no tiene perfil de cliente recibe primero el 403 de aceptación (borde)', async () => {
      await iniciar({ 'user-1': SIN_SERVICIO });
      mem.detalle.estado.clientes.delete('user-1');
      const res = await pedir('post', '/servicios', { cuerpo: cuerpo() });
      expect(res.body).toEqual(CUERPO_PENDIENTE);
    });
  });

  describe('el cuerpo de los demás errores conserva EXACTAMENTE { statusCode, message } (RF-12)', () => {
    const soloEsos = (cuerpoError: Record<string, unknown>) => Object.keys(cuerpoError).sort();

    it('401, 403 de rol, 403 de políticas generales, 404, 400, 409 y 500', async () => {
      await iniciar({ 'user-1': ACEPTO_TODO });

      const sinSesion = await pedir('get', '/servicios', { sinToken: true });
      expect([sinSesion.status, soloEsos(sinSesion.body)]).toEqual([401, ['message', 'statusCode']]);

      const rol = await pedir('get', '/servicios', { rol: 'conductor' });
      expect([rol.status, soloEsos(rol.body)]).toEqual([403, ['message', 'statusCode']]);

      const noEncontrado = await pedir('get', '/servicios/cccccccc-cccc-4ccc-8ccc-cccccccccccc');
      expect([noEncontrado.status, soloEsos(noEncontrado.body)]).toEqual([404, ['message', 'statusCode']]);

      const validacion = await pedir('post', '/servicios', { cuerpo: cuerpo({ precio: 1 }) });
      expect([validacion.status, validacion.body]).toEqual([400, { statusCode: 400, message: 'El campo "precio" no está permitido' }]);

      mem.repo.contarActivas.mockResolvedValueOnce(3);
      const limite = await pedir('post', '/servicios', { cuerpo: cuerpo() });
      expect([limite.status, soloEsos(limite.body)]).toEqual([409, ['message', 'statusCode']]);

      mem.repo.crear.mockRejectedValueOnce(new Error('No se pudo crear el servicio (código 57014)'));
      const inesperado = await pedir('post', '/servicios', { cuerpo: cuerpo() });
      expect([inesperado.status, soloEsos(inesperado.body)]).toEqual([500, ['message', 'statusCode']]);
      expect(JSON.stringify(inesperado.body)).not.toContain('57014');

      await iniciar({});
      const politicas = await pedir('post', '/servicios', { cuerpo: cuerpo() });
      expect([politicas.status, soloEsos(politicas.body)]).toEqual([403, ['message', 'statusCode']]);
    });
  });
});
