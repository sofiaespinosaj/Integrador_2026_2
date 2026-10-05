import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { emitirToken, reposLegalFalsos } from './helpers.js';
import {
  levantarApp,
  MS_HORA,
  MSG_NO_CANCELABLE_ESTADO,
  MSG_NO_CANCELABLE_PLAZO,
  repositorioDetalleEnMemoria,
  type RepositorioEnMemoria,
} from './servicios-detalle.helpers.js';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('HU06 POST /servicios/:id/cancelar (e2e)', () => {
  let app: INestApplication;
  let llave: CryptoKey;
  let mem: RepositorioEnMemoria;

  const iniciar = async (legal?: ReturnType<typeof reposLegalFalsos>) => {
    mem = repositorioDetalleEnMemoria();
    ({ app, llave } = await levantarApp(mem.repo, legal));
  };
  beforeEach(() => iniciar());
  afterEach(() => app.close());

  const cancelar = async (id: string, role: Parameters<typeof emitirToken>[1] = 'cliente', sub = 'user-1') =>
    request(app.getHttpServer())
      .post(`/servicios/${id}/cancelar`)
      .set('Authorization', `Bearer ${await emitirToken(llave, role, sub)}`);

  describe('cancelación permitida', () => {
    it('200 (no 201) con el detalle cancelado, sin cliente y con las acciones en falso', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      const res = await cancelar(ID);
      expect(res.status).toBe(200);
      expect(res.body.estado).toBe('cancelado');
      expect(res.body).not.toHaveProperty('clienteId');
      expect(res.body.acciones).toEqual({
        puedeEditar: false,
        motivoNoEditar: 'Este servicio ya no se puede editar',
        puedeCancelar: false,
        motivoNoCancelar: MSG_NO_CANCELABLE_ESTADO,
      });
    });

    it('registra al usuario de la sesión como actor y la hora del servidor', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      await cancelar(ID);
      const datos = mem.repo.cancelar.mock.calls[0][0];
      expect(datos).toMatchObject({ id: ID, clienteId: 'cli-1', userId: 'user-1' });
      expect(datos.ahora.toISOString()).toBe('2026-10-06T19:10:00.000Z');
    });

    it('con exactamente 2 h para la recogida se cancela (la política dice «2 horas o más»)', async () => {
      mem.sembrar('cli-1', 2 * MS_HORA, 'solicitado', ID);
      expect((await cancelar(ID)).status).toBe(200);
    });

    it('solicitud vencida (la hora ya pasó): se cancela, sin cobro', async () => {
      mem.sembrar('cli-1', -3 * MS_HORA, 'solicitado', ID);
      const res = await cancelar(ID);
      expect(res.status).toBe(200);
      expect(res.body.estado).toBe('cancelado');
    });

    it('pasa de «Activos» a «Historial» y libera el cupo', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      await cancelar(ID);
      const lista = async (estado: string) =>
        (
          await request(app.getHttpServer())
            .get(`/servicios?estado=${estado}`)
            .set('Authorization', `Bearer ${await emitirToken(llave, 'cliente')}`)
        ).body;
      expect(await lista('activos')).toEqual([]);
      expect((await lista('historial')).map((s: { id: string }) => s.id)).toEqual([ID]);
    });

    it('con la identidad SIN verificar también se cancela (una persona siempre puede cancelar lo suyo)', async () => {
      mem.sembrar('cli-3', 48 * MS_HORA, 'solicitado', ID);
      const res = await cancelar(ID, 'cliente', 'user-3');
      expect(res.status).toBe(200);
      expect(res.body.estado).toBe('cancelado');
    });
  });

  describe('reintento seguro', () => {
    it('cancelar dos veces → 200 las dos, y solo escribe una vez', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      const primera = await cancelar(ID);
      const segunda = await cancelar(ID);
      expect(primera.status).toBe(200);
      expect(segunda.status).toBe(200);
      expect(segunda.body.estado).toBe('cancelado');
      expect(mem.repo.cancelar).toHaveBeenCalledTimes(1);
    });

    it('un servicio ya cancelado devuelve 200 aunque su hora esté en el plazo bloqueado', async () => {
      mem.sembrar('cli-1', MS_HORA / 2, 'cancelado', ID);
      expect((await cancelar(ID)).status).toBe(200);
      expect(mem.repo.cancelar).not.toHaveBeenCalled();
    });
  });

  describe('409', () => {
    it.each([
      ['2 h menos 1 ms', 2 * MS_HORA - 1],
      ['faltan 30 minutos', MS_HORA / 2],
    ])('%s → mensaje del cargo y no cancela', async (_caso, delta) => {
      mem.sembrar('cli-1', delta, 'solicitado', ID);
      const res = await cancelar(ID);
      expect(res.status).toBe(409);
      expect(res.body.message).toBe(MSG_NO_CANCELABLE_PLAZO);
      expect(mem.repo.cancelar).not.toHaveBeenCalled();
      expect(mem.estado.servicios.get(ID)?.estado).toBe('solicitado');
    });

    it.each(['conductor_asignado', 'en_camino_recogida', 'en_lavadero', 'servicio_finalizado'])(
      'con estado «%s» → «ya no se puede cancelar desde la app»',
      async (estado) => {
        mem.sembrar('cli-1', 48 * MS_HORA, estado, ID);
        const res = await cancelar(ID);
        expect(res.status).toBe(409);
        expect(res.body.message).toBe(MSG_NO_CANCELABLE_ESTADO);
        expect(mem.repo.cancelar).not.toHaveBeenCalled();
      },
    );

    it('carrera: cambió a otro estado entre la lectura y el UPDATE → 409', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      mem.repo.cancelar.mockImplementationOnce(async () => {
        mem.estado.servicios.set(ID, { ...mem.estado.servicios.get(ID)!, estado: 'conductor_asignado' });
        return null;
      });
      const res = await cancelar(ID);
      expect(res.status).toBe(409);
      expect(res.body.message).toBe(MSG_NO_CANCELABLE_ESTADO);
    });
  });

  describe('quién puede', () => {
    it('404 con el MISMO cuerpo para un servicio ajeno y uno inexistente', async () => {
      mem.sembrar('cli-2', 48 * MS_HORA, 'solicitado', ID);
      const ajeno = await cancelar(ID);
      const inexistente = await cancelar('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
      expect(ajeno.status).toBe(404);
      expect(inexistente.status).toBe(404);
      expect(ajeno.body).toEqual(inexistente.body);
      expect(mem.repo.cancelar).not.toHaveBeenCalled();
      expect(mem.estado.servicios.get(ID)?.estado).toBe('solicitado');
    });

    it('identificador mal formado → 400 «Identificador no válido»', async () => {
      const res = await cancelar('no-es-un-uuid');
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Identificador no válido');
    });

    it.each(['conductor', 'admin'] as const)('403 para el rol %s', async (rol) => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      const res = await cancelar(ID, rol);
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'No tienes permiso para esta acción' });
      expect(mem.repo.cancelar).not.toHaveBeenCalled();
    });

    it('403 si la cuenta aún no tiene rol', async () => {
      const res = await cancelar(ID, null);
      expect(res.status).toBe(403);
      expect(res.body.message).toBe('Completa tu registro para continuar');
    });

    it('403 si es cliente pero todavía no tiene perfil', async () => {
      mem.estado.clientes.delete('user-1');
      expect((await cancelar(ID)).status).toBe(403);
      expect(mem.repo.cancelar).not.toHaveBeenCalled();
    });

    it('403 con políticas pendientes (regla global de la HU32, sin excepción)', async () => {
      await app.close();
      await iniciar(reposLegalFalsos());
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      const res = await cancelar(ID);
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'Debes aceptar la nueva versión de nuestras políticas' });
      expect(mem.repo.cancelar).not.toHaveBeenCalled();
    });

    it('401 sin token', async () => {
      const res = await request(app.getHttpServer()).post(`/servicios/${ID}/cancelar`);
      expect(res.status).toBe(401);
      expect(mem.repo.cancelar).not.toHaveBeenCalled();
    });
  });

  it('un error inesperado → 500 con mensaje fijo, sin detalles de la base', async () => {
    mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
    mem.repo.cancelar.mockRejectedValueOnce(new Error('No se pudo cancelar el servicio (código 57014)'));
    const res = await cancelar(ID);
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('57014');
  });
});
