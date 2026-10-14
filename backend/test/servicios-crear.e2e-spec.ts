import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { ServiciosGateway } from '../src/servicios/application/servicios.gateway.js';
import { Reloj } from '../src/servicios/domain/reloj.js';
import type { ClienteDelUsuario, DatosNuevoServicio, ServicioGuardado } from '../src/servicios/domain/servicio.js';
import {
  IdDuplicadoError,
  ServiciosRepositorio,
  TipoLavadoNoDisponibleError,
} from '../src/servicios/domain/servicios.repositorio.js';
import { VehiculosRepositorio } from '../src/vehiculos/domain/vehiculos.gateway.js';
import { ACEPTO_TODO, crearApp, crearLlaves, emitirToken, gatewayFalso, reposLegalFalsos } from './helpers.js';

// «Ahora» = martes 14:10 en Colombia. La franja del miércoles 07:00 es válida.
const AHORA = '2026-10-06T19:10:00.000Z';
const HORA_VALIDA = '2026-10-07T12:00:00.000Z';

const TIPO_ACTIVO = '622b0ea0-ee12-421c-8f54-bb1ee48dc6ca';
const TIPO_INACTIVO = '99999999-9999-4999-8999-999999999999';
const VEHICULO_1 = '11111111-1111-4111-8111-111111111111'; // de cli-1
const VEHICULO_2 = '22222222-2222-4222-8222-222222222222'; // de cli-2
const VEHICULO_INEXISTENTE = '33333333-3333-4333-8333-333333333333';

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

// Repositorio en memoria que imita a la base: el precio lo pone «el trigger» con el del catálogo.
function repositorioEnMemoria() {
  const estado = {
    clientes: new Map<string, ClienteDelUsuario>([
      ['user-1', { id: 'cli-1', identidadVerificada: true }],
      ['user-2', { id: 'cli-2', identidadVerificada: true }],
    ]),
    vehiculos: new Map<string, string>([
      [VEHICULO_1, 'cli-1'],
      [VEHICULO_2, 'cli-2'],
    ]),
    tiposActivos: new Map([[TIPO_ACTIVO, { nombre: 'Estándar', precio: 45000 }]]),
    servicios: new Map<string, ServicioGuardado>(),
  };
  const repo = {
    buscarClientePorUsuario: vi.fn(async (userId: string) => estado.clientes.get(userId) ?? null),
    buscarPorId: vi.fn(async (id: string) => estado.servicios.get(id) ?? null),
    vehiculoEsDelCliente: vi.fn(async (vehiculoId: string, clienteId: string) => estado.vehiculos.get(vehiculoId) === clienteId),
    tipoLavadoActivo: vi.fn(async (tipoId: string) => estado.tiposActivos.has(tipoId)),
    contarActivas: vi.fn(
      async (clienteId: string) =>
        [...estado.servicios.values()].filter(
          (s) => s.clienteId === clienteId && s.estado !== 'servicio_finalizado' && s.estado !== 'cancelado',
        ).length,
    ),
    crear: vi.fn(async (datos: DatosNuevoServicio): Promise<ServicioGuardado> => {
      if (estado.servicios.has(datos.id)) throw new IdDuplicadoError();
      const tipo = estado.tiposActivos.get(datos.tipoLavadoId);
      if (!tipo) throw new TipoLavadoNoDisponibleError();
      const s: ServicioGuardado = {
        id: datos.id,
        estado: 'solicitado',
        clienteId: datos.clienteId,
        tipoLavado: { id: datos.tipoLavadoId, nombre: tipo.nombre },
        precio: tipo.precio,
        vehiculoId: datos.vehiculoId,
        direccion: datos.direccion,
        latitud: datos.latitud,
        longitud: datos.longitud,
        fechaHoraRecogida: datos.fechaHoraRecogida,
        indicacionesAcceso: datos.indicacionesAcceso,
        creadoAt: AHORA,
      };
      estado.servicios.set(datos.id, s);
      return s;
    }),
  };
  // Servicio ya guardado (para los casos de idempotencia y de límite).
  const sembrar = (clienteId: string, id = randomUUID(), estadoServicio = 'solicitado') => {
    const s: ServicioGuardado = {
      id,
      estado: estadoServicio,
      clienteId,
      tipoLavado: { id: TIPO_ACTIVO, nombre: 'Estándar' },
      precio: 45000,
      vehiculoId: estado.vehiculos.get(VEHICULO_1) === clienteId ? VEHICULO_1 : VEHICULO_2,
      direccion: 'Calle sembrada 1-23',
      latitud: 5.07,
      longitud: -75.51,
      fechaHoraRecogida: HORA_VALIDA,
      indicacionesAcceso: null,
      creadoAt: AHORA,
    };
    estado.servicios.set(id, s);
    return s;
  };
  return { repo, estado, sembrar };
}

describe('HU06 POST /servicios (e2e)', () => {
  let llave: CryptoKey;
  let jwks: Awaited<ReturnType<typeof crearLlaves>>['jwks'];
  let app: INestApplication;
  let mem: ReturnType<typeof repositorioEnMemoria>;

  beforeAll(async () => {
    ({ privateKey: llave, jwks } = await crearLlaves());
  });

  const crear = async (legal = reposLegalFalsos({ 'user-1': ACEPTO_TODO, 'user-2': ACEPTO_TODO })) => {
    mem = repositorioEnMemoria();
    app = await crearApp(gatewayFalso(), jwks, legal, (builder) =>
      builder
        .overrideProvider(ServiciosGateway)
        .useValue({ getTiposLavado: vi.fn() })
        .overrideProvider(VehiculosRepositorio)
        .useValue({ listarPorUsuario: vi.fn() })
        .overrideProvider(ServiciosRepositorio)
        .useValue(mem.repo)
        .overrideProvider(Reloj)
        .useValue({ ahora: () => new Date(AHORA) }),
    );
  };

  beforeEach(() => crear());
  afterEach(() => app.close());

  const bearer = async (role: Parameters<typeof emitirToken>[1], sub = 'user-1') => `Bearer ${await emitirToken(llave, role, sub)}`;
  const enviar = async (body: unknown, role: Parameters<typeof emitirToken>[1] = 'cliente', sub = 'user-1') =>
    request(app.getHttpServer()).post('/servicios').set('Authorization', await bearer(role, sub)).send(body as object);

  describe('creación', () => {
    it('201 con la forma exacta y el precio del catálogo', async () => {
      const body = cuerpo();
      const res = await enviar(body);
      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: body.id,
        estado: 'solicitado',
        tipoLavado: { id: TIPO_ACTIVO, nombre: 'Estándar' },
        precio: 45000,
        vehiculoId: VEHICULO_1,
        direccion: 'Cra 23 # 45-12, torre 2',
        latitud: 5.0703,
        longitud: -75.5138,
        fechaHoraRecogida: HORA_VALIDA,
        indicacionesAcceso: 'Llaves en portería',
        creadoAt: AHORA,
      });
      expect(typeof res.body.precio).toBe('number');
      expect(res.body).not.toHaveProperty('clienteId');
    });

    it('el cliente se resuelve con el token, nunca con el cuerpo, y no se envía precio al repositorio', async () => {
      const res = await enviar(cuerpo(), 'cliente', 'user-2');
      // user-2 es cli-2 y VEHICULO_1 es de cli-1: el vehículo es ajeno → 404
      expect(res.status).toBe(404);
      const ok = await enviar(cuerpo({ vehiculoId: VEHICULO_2 }), 'cliente', 'user-2');
      expect(ok.status).toBe(201);
      const datos = mem.repo.crear.mock.calls[0][0] as unknown as Record<string, unknown>;
      expect(datos.clienteId).toBe('cli-2');
      expect(datos).not.toHaveProperty('precio');
    });

    it('sin indicaciones responde indicacionesAcceso null', async () => {
      const { indicacionesAcceso: _omitida, ...sin } = cuerpo();
      const res = await enviar(sin);
      expect(res.status).toBe(201);
      expect(res.body.indicacionesAcceso).toBeNull();
    });
  });

  describe('idempotencia (RF-22): el identificador se busca primero', () => {
    it('200 con el mismo servicio en el reintento, sin crear otro', async () => {
      const body = cuerpo();
      const primero = await enviar(body);
      const segundo = await enviar(body);
      expect(primero.status).toBe(201);
      expect(segundo.status).toBe(200);
      expect(segundo.body).toEqual(primero.body);
      expect(mem.repo.crear).toHaveBeenCalledTimes(1);
      expect(mem.estado.servicios.size).toBe(1);
    });

    it('(a) del mismo cliente → 200 aunque ya tenga el máximo de solicitudes activas', async () => {
      const objetivo = mem.sembrar('cli-1');
      mem.sembrar('cli-1');
      mem.sembrar('cli-1');
      const res = await enviar(cuerpo({ id: objetivo.id }));
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(objetivo.id);
      expect(mem.repo.contarActivas).not.toHaveBeenCalled();
      expect(mem.repo.crear).not.toHaveBeenCalled();
    });

    it('(b) del mismo cliente → 200 aunque la hora ya no cumpla el plazo ni el horario', async () => {
      const objetivo = mem.sembrar('cli-1');
      const res = await enviar(cuerpo({ id: objetivo.id, fechaHoraRecogida: '2026-10-06T12:00:00.000Z' }));
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(objetivo.id);
    });

    it('(c) de OTRO cliente → 409 genérico, sin revelar que existe', async () => {
      const ajeno = mem.sembrar('cli-2');
      const res = await enviar(cuerpo({ id: ajeno.id, vehiculoId: VEHICULO_1 }));
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ statusCode: 409, message: 'No se pudo crear la solicitud. Intenta de nuevo' });
      expect(JSON.stringify(res.body)).not.toContain(ajeno.direccion);
      expect(mem.repo.crear).not.toHaveBeenCalled();
    });

    it('(d) con un id nuevo se aplican las demás reglas: con 3 activas → 409; con 2 → 201', async () => {
      mem.sembrar('cli-1');
      mem.sembrar('cli-1');
      mem.sembrar('cli-1');
      const limite = await enviar(cuerpo());
      expect(limite.status).toBe(409);
      expect(limite.body).toEqual({
        statusCode: 409,
        message: 'Ya tienes 3 solicitudes activas. Espera a que termine alguna para pedir otra',
      });
      await crear();
      mem.sembrar('cli-1');
      mem.sembrar('cli-1');
      expect((await enviar(cuerpo())).status).toBe(201);
    });

    it('los servicios finalizados o cancelados no cuentan como activos', async () => {
      mem.sembrar('cli-1', randomUUID(), 'servicio_finalizado');
      mem.sembrar('cli-1', randomUUID(), 'cancelado');
      mem.sembrar('cli-1', randomUUID(), 'solicitado');
      expect((await enviar(cuerpo())).status).toBe(201);
    });
  });

  describe('lo que el cliente no puede mandar (RF-16)', () => {
    it('precio → 400 `El campo "precio" no está permitido`, sin crear nada', async () => {
      const res = await enviar(cuerpo({ precio: 1 }));
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ statusCode: 400, message: 'El campo "precio" no está permitido' });
      expect(mem.repo.crear).not.toHaveBeenCalled();
      expect(mem.estado.servicios.size).toBe(0);
    });

    it.each(['monto', 'descuento', 'estado', 'clienteId', 'conductorId', 'direccionEntrega'])(
      '%s → 400 por campo no permitido',
      async (campo) => {
        const res = await enviar(cuerpo({ [campo]: 'x' }));
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(`El campo "${campo}" no está permitido`);
        expect(mem.repo.crear).not.toHaveBeenCalled();
      },
    );
  });

  describe('validación del cuerpo (400 en español)', () => {
    it.each([
      ['id inválido', { id: 'abc' }, 'El identificador de la solicitud no es válido'],
      ['tipo de lavado inválido', { tipoLavadoId: 'abc' }, 'El tipo de lavado no es válido'],
      ['vehículo inválido', { vehiculoId: 'abc' }, 'El vehículo no es válido'],
      ['lavadero inválido', { lavaderoId: 'abc' }, 'El lavadero no es válido'],
      ['dirección vacía', { direccion: '   ' }, 'La dirección es obligatoria'],
      ['dirección corta', { direccion: 'Cra1' }, 'La dirección debe tener entre 5 y 200 caracteres'],
      ['dirección larga', { direccion: 'a'.repeat(201) }, 'La dirección debe tener entre 5 y 200 caracteres'],
      ['latitud fuera de rango', { latitud: 91 }, 'La ubicación no es válida'],
      ['longitud fuera de rango', { longitud: -181 }, 'La ubicación no es válida'],
      ['fecha sin «Z»', { fechaHoraRecogida: '2026-10-07T12:00:00' }, 'La fecha y hora no son válidas'],
      ['fecha que no es fecha', { fechaHoraRecogida: 'mañana' }, 'La fecha y hora no son válidas'],
      ['indicaciones de 501 caracteres', { indicacionesAcceso: 'a'.repeat(501) }, 'Las indicaciones no pueden pasar de 500 caracteres'],
    ])('%s', async (_nombre, parcial, mensaje) => {
      const res = await enviar(cuerpo(parcial));
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ statusCode: 400, message: mensaje });
      expect(mem.repo.crear).not.toHaveBeenCalled();
    });
  });

  describe('identidad, rol y sesión', () => {
    it('403 «Verifica tu identidad…» si la identidad no está verificada', async () => {
      mem.estado.clientes.set('user-1', { id: 'cli-1', identidadVerificada: false });
      const res = await enviar(cuerpo());
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'Verifica tu identidad para solicitar un servicio' });
      expect(mem.repo.crear).not.toHaveBeenCalled();
    });

    it('403 igual si todavía no tiene perfil de cliente', async () => {
      mem.estado.clientes.delete('user-1');
      const res = await enviar(cuerpo());
      expect(res.status).toBe(403);
      expect(res.body.message).toBe('Verifica tu identidad para solicitar un servicio');
    });

    it.each(['conductor', 'admin'] as const)('403 para el rol %s', async (rol) => {
      const res = await enviar(cuerpo(), rol);
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'No tienes permiso para esta acción' });
      expect(mem.repo.crear).not.toHaveBeenCalled();
    });

    it('403 si la cuenta aún no tiene rol', async () => {
      const res = await enviar(cuerpo(), null);
      expect(res.status).toBe(403);
      expect(res.body.message).toBe('Completa tu registro para continuar');
    });

    it('403 con políticas pendientes', async () => {
      await app.close();
      await crear(reposLegalFalsos());
      const res = await enviar(cuerpo());
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'Debes aceptar la nueva versión de nuestras políticas' });
      expect(mem.repo.crear).not.toHaveBeenCalled();
    });

    it('401 sin token', async () => {
      const res = await request(app.getHttpServer()).post('/servicios').send(cuerpo());
      expect(res.status).toBe(401);
      expect(mem.repo.crear).not.toHaveBeenCalled();
    });
  });

  describe('reglas de una solicitud nueva', () => {
    it('404 con el MISMO cuerpo para un vehículo ajeno y uno inexistente', async () => {
      const ajeno = await enviar(cuerpo({ vehiculoId: VEHICULO_2 }));
      const inexistente = await enviar(cuerpo({ vehiculoId: VEHICULO_INEXISTENTE }));
      expect(ajeno.status).toBe(404);
      expect(inexistente.status).toBe(404);
      expect(ajeno.body).toEqual({ statusCode: 404, message: 'No encontramos ese vehículo' });
      expect(inexistente.body).toEqual(ajeno.body);
    });

    it('400 con un tipo de lavado inactivo o inexistente', async () => {
      const res = await enviar(cuerpo({ tipoLavadoId: TIPO_INACTIVO }));
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ statusCode: 400, message: 'El tipo de lavado no existe o no está disponible' });
    });

    it.each([
      ['falta el plazo de 2 h', '2026-10-06T21:00:00.000Z'],
      ['domingo', '2026-10-11T15:00:00.000Z'],
      ['fuera del horario', '2026-10-07T22:30:00.000Z'],
      ['franja con milisegundos', '2026-10-07T12:00:00.500Z'],
      ['más allá del horizonte', '2026-10-21T15:00:00.000Z'],
    ])('400 si la hora no es válida (%s)', async (_nombre, fecha) => {
      const res = await enviar(cuerpo({ fechaHoraRecogida: fecha }));
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ statusCode: 400, message: 'La hora elegida ya no está disponible. Elige otra' });
      expect(mem.repo.crear).not.toHaveBeenCalled();
    });

    it('si el trigger rechaza el tipo a último momento → 400 con el mismo mensaje', async () => {
      mem.repo.crear.mockRejectedValueOnce(new TipoLavadoNoDisponibleError());
      const res = await enviar(cuerpo());
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('El tipo de lavado no existe o no está disponible');
    });
  });

  describe('errores del servidor', () => {
    it('500 con un mensaje fijo, sin detalles', async () => {
      mem.repo.crear.mockRejectedValueOnce(new Error('No se pudo crear el servicio (código 23502)'));
      const res = await enviar(cuerpo());
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ statusCode: 500, message: 'No pudimos crear tu solicitud. Intenta de nuevo' });
    });

    it('dos envíos a la vez con el mismo id: uno crea y el otro devuelve el mismo servicio', async () => {
      const body = cuerpo();
      const [a, b] = await Promise.all([enviar(body), enviar(body)]);
      expect([a.status, b.status].sort()).toEqual([200, 201]);
      expect(a.body.id).toBe(b.body.id);
      expect(mem.estado.servicios.size).toBe(1);
    });
  });
});
