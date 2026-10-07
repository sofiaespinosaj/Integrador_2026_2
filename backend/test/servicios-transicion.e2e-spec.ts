import { ConflictException, NotFoundException, type INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { MotorEstadosGateway } from '../src/servicios/application/motor-estados.gateway.js';
import { CASOS_CUENTA_BLOQUEADA } from './cuenta-guard.helpers.js';
import {
  ACEPTO_TODO,
  crearApp,
  crearLlaves,
  emitirToken,
  estadoCuentaVacio,
  gatewayFalso,
  reposLegalFalsos,
} from './helpers.js';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CONDUCTOR_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MOTIVO = 'Corrección de prueba del motor';
const AVANZAR = { estadoEsperado: 'conductor_asignado', estadoDestino: 'en_camino_recogida' };
const CORREGIR = { estadoEsperado: 'en_lavadero', estadoDestino: 'en_camino_lavadero', motivo: MOTIVO };

describe('HU09 POST /servicios/:id/transicion (e2e)', () => {
  let app: INestApplication;
  let llave: CryptoKey;
  let motor: { cambiar: ReturnType<typeof vi.fn> };
  let estados: ReturnType<typeof estadoCuentaVacio>;

  beforeEach(async () => {
    const llaves = await crearLlaves();
    llave = llaves.privateKey;
    motor = { cambiar: vi.fn(async (c) => ({ resultado: 'cambiado', estado: c.estadoDestino })) };
    estados = estadoCuentaVacio();
    app = await crearApp(
      gatewayFalso(),
      llaves.jwks,
      reposLegalFalsos({ 'user-1': ACEPTO_TODO, 'user-2': ACEPTO_TODO }),
      (b) => b.overrideProvider(MotorEstadosGateway).useValue(motor),
      estados,
    );
  });
  afterEach(() => app.close());

  const transicion = async (
    cuerpo: object,
    role: Parameters<typeof emitirToken>[1] = 'conductor',
    sub = 'user-1',
    id = ID,
  ) =>
    request(app.getHttpServer())
      .post(`/servicios/${id}/transicion`)
      .set('Authorization', `Bearer ${await emitirToken(llave, role, sub)}`)
      .send(cuerpo);

  describe('roles', () => {
    it('sin sesión → 401', async () => {
      const res = await request(app.getHttpServer()).post(`/servicios/${ID}/transicion`).send(AVANZAR);
      expect(res.status).toBe(401);
      expect(motor.cambiar).not.toHaveBeenCalled();
    });

    it('un cliente → 403 y el motor no se llama', async () => {
      const res = await transicion(AVANZAR, 'cliente');
      expect(res.status).toBe(403);
      expect(motor.cambiar).not.toHaveBeenCalled();
    });

    it('una cuenta sin rol → 403', async () => {
      const res = await transicion(AVANZAR, null);
      expect(res.status).toBe(403);
      expect(motor.cambiar).not.toHaveBeenCalled();
    });

    it('el rol «sistema» no existe para la API: un token con ese rol → 403', async () => {
      const res = await transicion({ estadoEsperado: 'vehiculo_entregado', estadoDestino: 'servicio_finalizado' }, 'sistema' as never);
      expect(res.status).toBe(403);
      expect(motor.cambiar).not.toHaveBeenCalled();
    });

    it('un conductor avanza: 200 (no 201) y el motor recibe el id y el rol del TOKEN', async () => {
      const res = await transicion(AVANZAR, 'conductor', 'user-2');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ resultado: 'cambiado', estado: 'en_camino_recogida' });
      expect(motor.cambiar).toHaveBeenCalledWith({
        servicioId: ID,
        estadoEsperado: 'conductor_asignado',
        estadoDestino: 'en_camino_recogida',
        actorId: 'user-2',
        rol: 'conductor',
        motivo: null,
        conductorId: null,
      });
    });

    it('un admin corrige con motivo: 200 y rol «admin»', async () => {
      const res = await transicion(CORREGIR, 'admin');
      expect(res.status).toBe(200);
      expect(motor.cambiar).toHaveBeenCalledWith(expect.objectContaining({ rol: 'admin', actorId: 'user-1', motivo: MOTIVO }));
    });

    it('un admin asigna con el conductor como parámetro', async () => {
      const res = await transicion({ estadoEsperado: 'solicitado', estadoDestino: 'conductor_asignado', conductorId: CONDUCTOR_ID }, 'admin');
      expect(res.status).toBe(200);
      expect(motor.cambiar).toHaveBeenCalledWith(expect.objectContaining({ conductorId: CONDUCTOR_ID, rol: 'admin', motivo: null }));
    });

    it('un reintento responde 200 «idempotente»', async () => {
      motor.cambiar.mockResolvedValue({ resultado: 'idempotente', estado: 'en_camino_recogida' });
      const res = await transicion(AVANZAR);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ resultado: 'idempotente', estado: 'en_camino_recogida' });
    });
  });

  describe('validación del cuerpo y de la ruta', () => {
    it('el id debe ser un uuid → 400', async () => {
      const res = await transicion(AVANZAR, 'conductor', 'user-1', 'no-es-uuid');
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Identificador no válido');
    });

    it.each([
      ['estadoEsperado fuera del enum', { ...AVANZAR, estadoEsperado: 'aprobado' }, 'El estado actual no es válido'],
      ['estadoDestino fuera del enum', { ...AVANZAR, estadoDestino: 'inventado' }, 'El estado de destino no es válido'],
      ['sin estadoDestino', { estadoEsperado: 'solicitado' }, 'El estado de destino no es válido'],
      ['motivo que no es texto', { ...CORREGIR, motivo: 123 }, 'El motivo no es válido'],
      ['conductorId que no es uuid', { ...AVANZAR, conductorId: 'no' }, 'El conductor no es válido'],
    ])('%s → 400', async (_caso, cuerpo, mensaje) => {
      const res = await transicion(cuerpo);
      expect(res.status).toBe(400);
      expect(res.body.message).toBe(mensaje);
      expect(motor.cambiar).not.toHaveBeenCalled();
    });

    it.each(['actor', 'actorId', 'rol', 'role', 'hora', 'fechaHora', 'createdAt'])(
      'el campo «%s» en el cuerpo se rechaza (el actor, el rol y la hora no vienen del cliente)',
      async (campo) => {
        const res = await transicion({ ...AVANZAR, [campo]: 'admin' });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(`El campo "${campo}" no está permitido`);
        expect(motor.cambiar).not.toHaveBeenCalled();
      },
    );
  });

  describe('reglas del caso de uso y errores de la base', () => {
    it('un conductor que pide finalizar → 409 con mensaje en español y sin llamar a la base', async () => {
      const res = await transicion({ estadoEsperado: 'vehiculo_entregado', estadoDestino: 'servicio_finalizado' });
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('No se puede pasar de «Vehículo entregado» a «Finalizado»');
      expect(motor.cambiar).not.toHaveBeenCalled();
    });

    it('un admin sin motivo en una corrección → 400', async () => {
      const res = await transicion({ ...CORREGIR, motivo: undefined }, 'admin');
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Escribe el motivo (mínimo 10 caracteres)');
      expect(motor.cambiar).not.toHaveBeenCalled();
    });

    it('asignar sin conductor → 400', async () => {
      const res = await transicion({ estadoEsperado: 'solicitado', estadoDestino: 'conductor_asignado' }, 'admin');
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Elige el conductor que atenderá el servicio');
    });

    it('un conductor que no es el asignado: el 404 de la base llega tal cual', async () => {
      motor.cambiar.mockRejectedValue(new NotFoundException('No encontramos este servicio'));
      const res = await transicion(AVANZAR);
      expect(res.status).toBe(404);
      expect(res.body.message).toBe('No encontramos este servicio');
    });

    it('el servicio cambió de estado → 409', async () => {
      motor.cambiar.mockRejectedValue(new ConflictException('El servicio cambió de estado; vuelve a cargarlo'));
      const res = await transicion(AVANZAR);
      expect(res.status).toBe(409);
    });
  });

  // El endpoint pasa por el EstadoCuentaGuard de la HU33 con su comportamiento fail-closed: la cuenta que no está activa
  // recibe el error de siempre y NO se transiciona nada.
  describe('guards globales (EstadoCuentaGuard, fail-closed)', () => {
    it.each(
      CASOS_CUENTA_BLOQUEADA.flatMap((c) => (['conductor', 'admin'] as const).map((role) => [c.nombre, role, c] as const)),
    )('cuenta %s (%s) → error de siempre y el motor no se llama', async (_nombre, role, caso) => {
      caso.preparar(estados.estadoDe);
      const res = await transicion(role === 'admin' ? CORREGIR : AVANZAR, role);
      expect(res.status).toBe(caso.status);
      if (caso.code) expect(res.body.code).toBe(caso.code);
      expect(motor.cambiar).not.toHaveBeenCalled();
    });
  });
});
