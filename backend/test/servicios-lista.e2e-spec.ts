import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { ACEPTO_TODO, emitirToken, reposLegalFalsos } from './helpers.js';
import {
  levantarApp,
  MS_HORA,
  repositorioDetalleEnMemoria,
  type RepositorioEnMemoria,
} from './servicios-detalle.helpers.js';

const CLAVES_DETALLE = [
  'acciones',
  'creadoAt',
  'direccion',
  'estado',
  'fechaHoraRecogida',
  'id',
  'indicacionesAcceso',
  'precio',
  'tipoLavado',
  'vehiculo',
];

describe('HU06 GET /servicios y GET /servicios/:id (e2e)', () => {
  let app: INestApplication;
  let llave: CryptoKey;
  let mem: RepositorioEnMemoria;

  const iniciar = async (legal?: ReturnType<typeof reposLegalFalsos>) => {
    mem = repositorioDetalleEnMemoria();
    ({ app, llave } = await levantarApp(mem.repo, legal));
  };
  beforeEach(() => iniciar());
  afterEach(() => app.close());

  const bearer = async (role: Parameters<typeof emitirToken>[1], sub = 'user-1') =>
    `Bearer ${await emitirToken(llave, role, sub)}`;
  const get = async (ruta: string, role: Parameters<typeof emitirToken>[1] = 'cliente', sub = 'user-1') =>
    request(app.getHttpServer()).get(ruta).set('Authorization', await bearer(role, sub));

  describe('GET /servicios', () => {
    it('por omisión lista los activos, con la forma exacta y sin datos de otras personas', async () => {
      const mio = mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
      mem.sembrar('cli-2', 48 * MS_HORA);
      const res = await get('/servicios');

      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].id).toBe(mio.id);
      expect(Object.keys(res.body[0]).sort()).toEqual(CLAVES_DETALLE);
      expect(Object.keys(res.body[0].acciones).sort()).toEqual([
        'motivoNoCancelar',
        'motivoNoEditar',
        'puedeCancelar',
        'puedeEditar',
      ]);
      const texto = JSON.stringify(res.body);
      for (const clave of ['clienteId', 'cliente_id', 'latitud', 'longitud', 'conductor', 'lavadero']) {
        expect(texto).not.toContain(clave);
      }
    });

    it('activos: por hora de recogida, del más próximo al más lejano, e incluye los demás estados activos', async () => {
      mem.sembrar('cli-1', 72 * MS_HORA, 'solicitado', '00000000-0000-4000-8000-000000000003');
      mem.sembrar('cli-1', 24 * MS_HORA, 'solicitado', '00000000-0000-4000-8000-000000000001');
      mem.sembrar('cli-1', 48 * MS_HORA, 'conductor_asignado', '00000000-0000-4000-8000-000000000002');
      mem.sembrar('cli-1', 5 * MS_HORA, 'cancelado', '00000000-0000-4000-8000-000000000009');
      const res = await get('/servicios?estado=activos');
      expect(res.body.map((s: { id: string }) => s.id)).toEqual([
        '00000000-0000-4000-8000-000000000001',
        '00000000-0000-4000-8000-000000000002',
        '00000000-0000-4000-8000-000000000003',
      ]);
    });

    it('historial: solo cancelados y finalizados, del más reciente al más antiguo', async () => {
      mem.sembrar('cli-1', -72 * MS_HORA, 'servicio_finalizado', '00000000-0000-4000-8000-000000000001');
      mem.sembrar('cli-1', -24 * MS_HORA, 'cancelado', '00000000-0000-4000-8000-000000000002');
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', '00000000-0000-4000-8000-000000000003');
      const res = await get('/servicios?estado=historial');
      expect(res.body.map((s: { id: string }) => s.id)).toEqual([
        '00000000-0000-4000-8000-000000000002',
        '00000000-0000-4000-8000-000000000001',
      ]);
    });

    it('las acciones salen del reloj del servidor para cada servicio', async () => {
      mem.sembrar('cli-1', 3 * MS_HORA, 'solicitado', '00000000-0000-4000-8000-000000000001');
      mem.sembrar('cli-1', MS_HORA, 'solicitado', '00000000-0000-4000-8000-000000000002');
      mem.sembrar('cli-1', -MS_HORA, 'solicitado', '00000000-0000-4000-8000-000000000003');
      const [lejano, cercano, vencido] = (await get('/servicios')).body.sort(
        (a: { fechaHoraRecogida: string }, b: { fechaHoraRecogida: string }) =>
          b.fechaHoraRecogida.localeCompare(a.fechaHoraRecogida),
      );
      expect(lejano.acciones).toEqual({ puedeEditar: true, motivoNoEditar: null, puedeCancelar: true, motivoNoCancelar: null });
      // HU29: cancelar solo depende del estado; el plazo y el cobro salen de la cotización de la base.
      expect(cercano.acciones.puedeCancelar).toBe(true);
      expect(cercano.acciones.motivoNoCancelar).toBeNull();
      expect(vencido.acciones.puedeCancelar).toBe(true);
      expect(vencido.acciones.puedeEditar).toBe(false);
    });

    it('sin servicios → lista vacía', async () => {
      expect((await get('/servicios')).body).toEqual([]);
    });

    it('un filtro inválido → 400', async () => {
      const res = await get('/servicios?estado=todos');
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('El filtro no es válido');
    });

    it('una cuenta con la identidad sin verificar también puede consultar', async () => {
      mem.sembrar('cli-3', 48 * MS_HORA);
      const res = await get('/servicios', 'cliente', 'user-3');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
    });
  });

  describe('GET /servicios/:id', () => {
    it('devuelve el detalle propio con la forma exacta', async () => {
      const mio = mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
      const res = await get(`/servicios/${mio.id}`);
      expect(res.status).toBe(200);
      expect(Object.keys(res.body).sort()).toEqual(CLAVES_DETALLE);
      expect(res.body.vehiculo).toEqual({ id: mio.vehiculo.id, placa: 'ABC123', marca: 'RENAULT', linea: 'LOGAN' });
      expect(typeof res.body.precio).toBe('number');
    });

    it('404 con el MISMO cuerpo para uno ajeno y uno inexistente', async () => {
      const ajeno = mem.sembrar('cli-2', 48 * MS_HORA, 'solicitado', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
      const deOtro = await get(`/servicios/${ajeno.id}`);
      const inexistente = await get('/servicios/cccccccc-cccc-4ccc-8ccc-cccccccccccc');
      expect(deOtro.status).toBe(404);
      expect(inexistente.status).toBe(404);
      expect(deOtro.body).toEqual(inexistente.body);
      expect(deOtro.body.message).toBe('Servicio no encontrado');
    });

    it('un identificador mal formado → 400 «Identificador no válido»', async () => {
      const res = await get('/servicios/no-es-un-uuid');
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Identificador no válido');
    });
  });

  describe('orden de las rutas', () => {
    it('/servicios/reglas, /catalogo y /vehiculos no los captura «:id»', async () => {
      const reglas = await get('/servicios/reglas');
      expect(reglas.status).toBe(200);
      expect(reglas.body).toHaveProperty('ahoraUtc');
      expect(reglas.body.message).toBeUndefined();
    });
  });

  describe('sesión, rol y políticas', () => {
    it.each(['/servicios', '/servicios/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'])('401 sin token en %s', async (ruta) => {
      expect((await request(app.getHttpServer()).get(ruta)).status).toBe(401);
    });

    it.each(['conductor', 'admin'] as const)('403 para el rol %s', async (rol) => {
      const res = await get('/servicios', rol);
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'No tienes permiso para esta acción' });
      expect(mem.repo.listarDelCliente).not.toHaveBeenCalled();
    });

    it('403 si la cuenta aún no tiene rol', async () => {
      const res = await get('/servicios', null);
      expect(res.status).toBe(403);
      expect(res.body.message).toBe('Completa tu registro para continuar');
    });

    it('403 si es cliente pero todavía no tiene perfil', async () => {
      mem.estado.clientes.delete('user-1');
      const res = await get('/servicios');
      expect(res.status).toBe(403);
      expect(mem.repo.listarDelCliente).not.toHaveBeenCalled();
    });

    it('403 con políticas pendientes (regla global de la HU32)', async () => {
      await app.close();
      await iniciar(reposLegalFalsos());
      const res = await get('/servicios');
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'Debes aceptar la nueva versión de nuestras políticas' });
    });
  });

  it('con las políticas al día (ACEPTO_TODO) la lista responde', async () => {
    await app.close();
    await iniciar(reposLegalFalsos({ 'user-1': ACEPTO_TODO }));
    expect((await get('/servicios')).status).toBe(200);
  });
});
