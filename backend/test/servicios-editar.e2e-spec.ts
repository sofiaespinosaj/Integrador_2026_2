import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { emitirToken, reposLegalFalsos } from './helpers.js';
import {
  HORA_NUEVA_VALIDA,
  levantarApp,
  MS_HORA,
  MSG_NO_EDITABLE,
  repositorioDetalleEnMemoria,
  type RepositorioEnMemoria,
} from './servicios-detalle.helpers.js';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('HU06 PATCH /servicios/:id (e2e)', () => {
  let app: INestApplication;
  let llave: CryptoKey;
  let mem: RepositorioEnMemoria;

  const iniciar = async (legal?: ReturnType<typeof reposLegalFalsos>) => {
    mem = repositorioDetalleEnMemoria();
    ({ app, llave } = await levantarApp(mem.repo, legal));
  };
  beforeEach(() => iniciar());
  afterEach(() => app.close());

  const patch = async (
    id: string,
    body: unknown,
    role: Parameters<typeof emitirToken>[1] = 'cliente',
    sub = 'user-1',
  ) =>
    request(app.getHttpServer())
      .patch(`/servicios/${id}`)
      .set('Authorization', `Bearer ${await emitirToken(llave, role, sub)}`)
      .send(body as object);

  describe('edición permitida', () => {
    it('200 con el detalle actualizado y las acciones; solo cambia lo enviado', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      const res = await patch(ID, { indicacionesAcceso: 'Timbre 2' });
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(ID);
      expect(res.body.indicacionesAcceso).toBe('Timbre 2');
      expect(res.body.direccion).toBe('Calle sembrada 1-23');
      expect(res.body).not.toHaveProperty('clienteId');
      expect(res.body.acciones.puedeEditar).toBe(true);
    });

    it('cambia la hora con las reglas de creación', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      const res = await patch(ID, { fechaHoraRecogida: HORA_NUEVA_VALIDA });
      expect(res.status).toBe(200);
      expect(res.body.fechaHoraRecogida).toBe(HORA_NUEVA_VALIDA);
    });

    it('cambia la dirección con sus coordenadas', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      const res = await patch(ID, { direccion: '  Cra 23 # 45-12  ', latitud: 5.07, longitud: -75.52 });
      expect(res.status).toBe(200);
      expect(res.body.direccion).toBe('Cra 23 # 45-12');
      expect(mem.repo.actualizar.mock.calls[0][0].cambios).toEqual({
        direccion: 'Cra 23 # 45-12',
        latitud: 5.07,
        longitud: -75.52,
      });
    });

    it('un texto vacío en las indicaciones las borra (nulo)', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID, { indicacionesAcceso: 'En portería' });
      const res = await patch(ID, { indicacionesAcceso: '' });
      expect(res.status).toBe(200);
      expect(res.body.indicacionesAcceso).toBeNull();
    });

    it('con exactamente 2 h para la recogida sí se edita (inclusive)', async () => {
      mem.sembrar('cli-1', 2 * MS_HORA, 'solicitado', ID);
      expect((await patch(ID, { indicacionesAcceso: 'x' })).status).toBe(200);
    });

    it('no toca el precio ni el estado', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      const res = await patch(ID, { indicacionesAcceso: 'x' });
      expect(res.body.precio).toBe(45000);
      expect(res.body.estado).toBe('solicitado');
    });
  });

  describe('409 «Este servicio ya no se puede editar»', () => {
    it.each(['conductor_asignado', 'en_camino_recogida', 'cancelado', 'servicio_finalizado'])(
      'con estado «%s»',
      async (estado) => {
        mem.sembrar('cli-1', 48 * MS_HORA, estado, ID);
        const res = await patch(ID, { indicacionesAcceso: 'x' });
        expect(res.status).toBe(409);
        expect(res.body.message).toBe(MSG_NO_EDITABLE);
        expect(mem.repo.actualizar).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['faltan menos de 2 h', MS_HORA],
      ['2 h menos 1 ms', 2 * MS_HORA - 1],
      ['la hora ya pasó (vencida)', -MS_HORA],
    ])('%s', async (_caso, delta) => {
      mem.sembrar('cli-1', delta, 'solicitado', ID);
      const res = await patch(ID, { indicacionesAcceso: 'x' });
      expect(res.status).toBe(409);
      expect(res.body.message).toBe(MSG_NO_EDITABLE);
    });

    it('mover la hora no sirve para eludir las 2 h: con la recogida a 1 h no se puede editar', async () => {
      mem.sembrar('cli-1', MS_HORA, 'solicitado', ID);
      expect((await patch(ID, { fechaHoraRecogida: HORA_NUEVA_VALIDA })).status).toBe(409);
    });
  });

  describe('400', () => {
    beforeEach(() => mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID));

    it('hora nueva que no cumple las reglas → «La hora elegida ya no está disponible»', async () => {
      const res = await patch(ID, { fechaHoraRecogida: '2026-10-11T15:00:00.000Z' }); // domingo
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('La hora elegida ya no está disponible. Elige otra');
      expect(mem.repo.actualizar).not.toHaveBeenCalled();
    });

    it.each(['precio', 'estado', 'vehiculoId', 'tipoLavadoId', 'clienteId', 'id', 'conductorId'])(
      'el campo «%s» no está permitido',
      async (campo) => {
        const res = await patch(ID, { indicacionesAcceso: 'x', [campo]: 'x' });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(`El campo "${campo}" no está permitido`);
        expect(mem.repo.actualizar).not.toHaveBeenCalled();
      },
    );

    it('dirección sin coordenadas', async () => {
      const res = await patch(ID, { direccion: 'Cra 23 # 45-12' });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Para cambiar la dirección envía también la ubicación');
    });

    it('coordenadas sin dirección', async () => {
      const res = await patch(ID, { latitud: 5.07, longitud: -75.5 });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Para cambiar la dirección envía también la ubicación');
    });

    it('cuerpo vacío → «Indica al menos un dato para modificar»', async () => {
      const res = await patch(ID, {});
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Indica al menos un dato para modificar');
    });

    it('identificador mal formado → «Identificador no válido»', async () => {
      const res = await patch('no-es-un-uuid', { indicacionesAcceso: 'x' });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Identificador no válido');
    });
  });

  describe('quién puede', () => {
    it('404 con el MISMO cuerpo para un servicio ajeno y uno inexistente', async () => {
      mem.sembrar('cli-2', 48 * MS_HORA, 'solicitado', ID);
      const ajeno = await patch(ID, { indicacionesAcceso: 'x' });
      const inexistente = await patch('cccccccc-cccc-4ccc-8ccc-cccccccccccc', { indicacionesAcceso: 'x' });
      expect(ajeno.status).toBe(404);
      expect(inexistente.status).toBe(404);
      expect(ajeno.body).toEqual(inexistente.body);
      expect(mem.repo.actualizar).not.toHaveBeenCalled();
    });

    it('403 «Verifica tu identidad…» si la identidad no está verificada (editar la exige)', async () => {
      mem.sembrar('cli-3', 48 * MS_HORA, 'solicitado', ID);
      const res = await patch(ID, { indicacionesAcceso: 'x' }, 'cliente', 'user-3');
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'Verifica tu identidad para solicitar un servicio' });
      expect(mem.repo.actualizar).not.toHaveBeenCalled();
    });

    it.each(['conductor', 'admin'] as const)('403 para el rol %s', async (rol) => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      const res = await patch(ID, { indicacionesAcceso: 'x' }, rol);
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'No tienes permiso para esta acción' });
      expect(mem.repo.actualizar).not.toHaveBeenCalled();
    });

    it('403 si la cuenta aún no tiene rol', async () => {
      const res = await patch(ID, { indicacionesAcceso: 'x' }, null);
      expect(res.status).toBe(403);
      expect(res.body.message).toBe('Completa tu registro para continuar');
    });

    it('403 con políticas pendientes (regla global, sin excepción)', async () => {
      await app.close();
      await iniciar(reposLegalFalsos());
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      const res = await patch(ID, { indicacionesAcceso: 'x' });
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'Debes aceptar la nueva versión de nuestras políticas' });
      expect(mem.repo.actualizar).not.toHaveBeenCalled();
    });

    it('401 sin token', async () => {
      const res = await request(app.getHttpServer()).patch(`/servicios/${ID}`).send({ indicacionesAcceso: 'x' });
      expect(res.status).toBe(401);
      expect(mem.repo.actualizar).not.toHaveBeenCalled();
    });
  });

  it('un error inesperado → 500 con mensaje fijo, sin detalles de la base', async () => {
    mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
    mem.repo.actualizar.mockRejectedValueOnce(new Error('No se pudo actualizar el servicio (código 57014)'));
    const res = await patch(ID, { indicacionesAcceso: 'x' });
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('57014');
  });
});
