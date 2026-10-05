import { InternalServerErrorException, type INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { ServiciosGateway } from '../src/servicios/application/servicios.gateway.js';
import { VehiculosRepositorio } from '../src/vehiculos/domain/vehiculos.gateway.js';
import { ACEPTO_TODO, crearApp, crearLlaves, emitirToken, gatewayFalso, reposLegalFalsos } from './helpers.js';

const CATALOGO = [
  { id: '11111111-1111-4111-8111-111111111111', nombre: 'Estándar', descripcion: 'Lavado básico', precioBase: 45000 },
  { id: '22222222-2222-4222-8222-222222222222', nombre: '10/10', descripcion: null, precioBase: 90000 },
];

// Vehículo como lo devuelve HU03: con datos que HU05 no debe dejar salir.
const VEHICULO_COMPLETO = {
  id: 'veh-1',
  clienteId: 'cli-1',
  placa: 'ABC123',
  marca: 'RENAULT',
  linea: 'LOGAN',
  modelo: 2020,
  color: 'GRIS',
  cedulaPropietario: '1000000000',
  vin: '9FBLSRAC4LM123456',
  numeroMotor: 'MOTOR-SECRETO',
  chasis: 'CHASIS-SECRETO',
  soatInfo: { poliza: 'x' },
  rtmInfo: { certificado: 'y' },
  propietarioNombres: 'PERSONA DE PRUEBA',
  tarjetaPropiedadUrl: 'https://ejemplo.test/tarjeta.jpg',
};

describe('HU05 servicios: catálogo y vehículos (e2e)', () => {
  let llave: CryptoKey;
  let jwks: Awaited<ReturnType<typeof crearLlaves>>['jwks'];
  let app: INestApplication;
  let serviciosGateway: { getTiposLavado: ReturnType<typeof vi.fn> };
  let vehiculosRepo: { listarPorUsuario: ReturnType<typeof vi.fn> };

  beforeAll(async () => {
    ({ privateKey: llave, jwks } = await crearLlaves());
  });

  // Todos los usuarios de las pruebas tienen las políticas al día, salvo que se indique.
  const crear = async (legal = reposLegalFalsos({ 'user-1': ACEPTO_TODO, 'user-2': ACEPTO_TODO })) => {
    serviciosGateway = { getTiposLavado: vi.fn().mockResolvedValue(CATALOGO) };
    vehiculosRepo = { listarPorUsuario: vi.fn().mockResolvedValue([VEHICULO_COMPLETO]) };
    app = await crearApp(gatewayFalso(), jwks, legal, (builder) =>
      builder
        .overrideProvider(ServiciosGateway)
        .useValue(serviciosGateway)
        .overrideProvider(VehiculosRepositorio)
        .useValue(vehiculosRepo),
    );
  };

  beforeEach(() => crear());
  afterEach(() => app.close());

  const http = () => request(app.getHttpServer());
  const token = (role: Parameters<typeof emitirToken>[1], sub = 'user-1') => emitirToken(llave, role, sub);
  const bearer = async (role: Parameters<typeof emitirToken>[1], sub = 'user-1') => `Bearer ${await token(role, sub)}`;
  const RUTAS = ['/servicios/catalogo', '/servicios/vehiculos'];

  describe('GET /servicios/catalogo', () => {
    it('200 con la forma exacta, leyendo con el token del usuario', async () => {
      const jwt = await token('cliente');
      const res = await http().get('/servicios/catalogo').set('Authorization', `Bearer ${jwt}`).expect(200);
      expect(res.body).toEqual(CATALOGO);
      expect(serviciosGateway.getTiposLavado).toHaveBeenCalledWith(jwt);
    });

    it('200 con lista vacía si no hay tipos activos', async () => {
      serviciosGateway.getTiposLavado.mockResolvedValue([]);
      const res = await http().get('/servicios/catalogo').set('Authorization', await bearer('cliente')).expect(200);
      expect(res.body).toEqual([]);
    });

    it('ignora un precio enviado en la URL (RF-15)', async () => {
      const res = await http().get('/servicios/catalogo?precio=1&precioBase=1').set('Authorization', await bearer('cliente')).expect(200);
      expect(res.body.map((t: { precioBase: number }) => t.precioBase)).toEqual([45000, 90000]);
      expect(serviciosGateway.getTiposLavado).toHaveBeenCalledTimes(1);
      expect(serviciosGateway.getTiposLavado).toHaveBeenCalledWith(expect.any(String));
    });

    it('500 con un mensaje fijo en español si falla la lectura', async () => {
      serviciosGateway.getTiposLavado.mockRejectedValue(
        new InternalServerErrorException('No pudimos cargar los tipos de lavado. Intenta de nuevo'),
      );
      const res = await http().get('/servicios/catalogo').set('Authorization', await bearer('cliente')).expect(500);
      expect(res.body).toEqual({ statusCode: 500, message: 'No pudimos cargar los tipos de lavado. Intenta de nuevo' });
    });
  });

  describe('GET /servicios/vehiculos', () => {
    it('200 con solo id, placa, marca, línea, modelo y color', async () => {
      const res = await http().get('/servicios/vehiculos').set('Authorization', await bearer('cliente')).expect(200);
      expect(res.body).toEqual([{ id: 'veh-1', placa: 'ABC123', marca: 'RENAULT', linea: 'LOGAN', modelo: 2020, color: 'GRIS' }]);
    });

    it('nunca devuelve datos sensibles del vehículo ni del propietario (RNF-02)', async () => {
      const res = await http().get('/servicios/vehiculos').set('Authorization', await bearer('cliente')).expect(200);
      const texto = JSON.stringify(res.body);
      for (const secreto of ['1000000000', '9FBLSRAC4LM123456', 'MOTOR-SECRETO', 'CHASIS-SECRETO', 'PERSONA DE PRUEBA', 'tarjeta.jpg', 'soatInfo', 'rtmInfo', 'cedulaPropietario']) {
        expect(texto).not.toContain(secreto);
      }
    });

    it('consulta con el id del token, nunca con uno enviado por el cliente (RF-06)', async () => {
      await http().get('/servicios/vehiculos?userId=user-2&clienteId=cli-9').set('Authorization', await bearer('cliente', 'user-1')).expect(200);
      expect(vehiculosRepo.listarPorUsuario).toHaveBeenLastCalledWith('user-1');

      await http().get('/servicios/vehiculos').set('Authorization', await bearer('cliente', 'user-2')).expect(200);
      expect(vehiculosRepo.listarPorUsuario).toHaveBeenLastCalledWith('user-2');
    });

    it('200 con lista vacía si el cliente no tiene vehículos', async () => {
      vehiculosRepo.listarPorUsuario.mockResolvedValue([]);
      const res = await http().get('/servicios/vehiculos').set('Authorization', await bearer('cliente')).expect(200);
      expect(res.body).toEqual([]);
    });
  });

  describe.each(RUTAS)('acceso a %s', (ruta) => {
    it('401 sin token', async () => {
      await http().get(ruta).expect(401);
      expect(serviciosGateway.getTiposLavado).not.toHaveBeenCalled();
      expect(vehiculosRepo.listarPorUsuario).not.toHaveBeenCalled();
    });

    it.each(['conductor', 'admin'] as const)('403 para el rol %s', async (rol) => {
      const res = await http().get(ruta).set('Authorization', await bearer(rol)).expect(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'No tienes permiso para esta acción' });
      expect(serviciosGateway.getTiposLavado).not.toHaveBeenCalled();
      expect(vehiculosRepo.listarPorUsuario).not.toHaveBeenCalled();
    });

    it('403 si la cuenta aún no tiene rol', async () => {
      const res = await http().get(ruta).set('Authorization', await bearer(null)).expect(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'Completa tu registro para continuar' });
    });

    it('403 si tiene políticas pendientes de aceptar', async () => {
      await app.close();
      await crear(reposLegalFalsos());
      const res = await http().get(ruta).set('Authorization', await bearer('cliente')).expect(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'Debes aceptar la nueva versión de nuestras políticas' });
      expect(serviciosGateway.getTiposLavado).not.toHaveBeenCalled();
      expect(vehiculosRepo.listarPorUsuario).not.toHaveBeenCalled();
    });
  });

  describe('POST /servicios/solicitar (eliminada, RF-14)', () => {
    it('404: la ruta ya no existe, ni siquiera con un precio en el cuerpo', async () => {
      await http()
        .post('/servicios/solicitar')
        .set('Authorization', await bearer('cliente'))
        .send({ vehiculoId: '33333333-3333-4333-8333-333333333333', tipoLavadoId: CATALOGO[0].id, precio: 1 })
        .expect(404);
    });
  });
});
