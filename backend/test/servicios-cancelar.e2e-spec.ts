import type { INestApplication } from '@nestjs/common';
import { ConflictException } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { CASOS_CUENTA_BLOQUEADA } from './cuenta-guard.helpers.js';
import { emitirToken, estadoCuentaVacio, reposLegalFalsos } from './helpers.js';
import {
  cancelacionEnMemoria,
  COTIZACION_SIN_COBRO,
  levantarApp,
  MS_HORA,
  MSG_NO_CANCELABLE_ESTADO,
  notificadorFalso,
  repositorioDetalleEnMemoria,
  type CancelacionEnMemoria,
  type RepositorioEnMemoria,
} from './servicios-detalle.helpers.js';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COTIZACION_CON_COBRO = { ...COTIZACION_SIN_COBRO, aplicaCobro: true, conductorAsignado: true, minutosRestantes: 95 };

// HU29: POST /servicios/:id/cancelar con la AppModule real (guards, pipes y filtro) y repositorios simulados: la base
// nunca se toca. La REGLA del cobro vive en la base y se prueba allí (M2-prueba-bordes.sql); aquí se prueba el contrato.
describe('HU29 POST /servicios/:id/cancelar (e2e)', () => {
  let app: INestApplication;
  let llave: CryptoKey;
  let mem: RepositorioEnMemoria;
  let cancelacion: CancelacionEnMemoria;
  let notificador: ReturnType<typeof notificadorFalso>;
  let estadoCuenta: ReturnType<typeof estadoCuentaVacio>;

  const iniciar = async (legal?: ReturnType<typeof reposLegalFalsos>) => {
    mem = repositorioDetalleEnMemoria();
    cancelacion = cancelacionEnMemoria(mem);
    notificador = notificadorFalso();
    estadoCuenta = estadoCuentaVacio();
    ({ app, llave } = await levantarApp(mem.repo, legal, { cancelacion, notificador, estadoCuenta }));
  };
  beforeEach(() => iniciar());
  afterEach(() => app.close());

  const cancelar = async (
    id: string,
    cuerpo?: unknown,
    role: Parameters<typeof emitirToken>[1] = 'cliente',
    sub = 'user-1',
  ) => {
    const req = request(app.getHttpServer())
      .post(`/servicios/${id}/cancelar`)
      .set('Authorization', `Bearer ${await emitirToken(llave, role, sub)}`);
    return cuerpo === undefined ? req : req.send(cuerpo as object);
  };

  describe('cancelación permitida', () => {
    it('200 (no 201) con el detalle cancelado, sin cliente, con las acciones en falso y con lo guardado', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      const res = await cancelar(ID);
      expect(res.status).toBe(200);
      expect(res.body.estado).toBe('cancelado');
      expect(res.body).not.toHaveProperty('clienteId');
      expect(res.body.cancelacion).toEqual({ aplicoCobro: false, monto: null });
      expect(res.body.acciones).toEqual({
        puedeEditar: false,
        motivoNoEditar: 'Este servicio ya no se puede editar',
        puedeCancelar: false,
        motivoNoCancelar: MSG_NO_CANCELABLE_ESTADO,
      });
    });

    it('envía a la base el usuario de la sesión, el servicio y lo que el cliente vio', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      await cancelar(ID, { cotizacion: { aplicaCobro: false, monto: null } });
      expect(cancelacion.cancelar).toHaveBeenCalledWith('user-1', ID, { aplicaCobro: false, monto: null });
    });

    it('sin cuerpo envía null (compatibilidad con la app anterior)', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      expect((await cancelar(ID)).status).toBe(200);
      expect(cancelacion.cancelar).toHaveBeenCalledWith('user-1', ID, null);
    });

    it('con cobro y monto nulo devuelve lo guardado («valor por definir»: nunca 0)', async () => {
      mem.sembrar('cli-1', MS_HORA, 'conductor_asignado', ID);
      cancelacion.cancelar.mockImplementationOnce(async () => {
        mem.estado.servicios.set(ID, { ...mem.estado.servicios.get(ID)!, estado: 'cancelado' });
        return { tipo: 'cancelado', aplicoCobro: true, monto: null, canceladoAt: '2026-10-06T19:10:00.000Z', conductorId: 'c-1' };
      });
      const res = await cancelar(ID, { cotizacion: { aplicaCobro: true, monto: null } });
      expect(res.status).toBe(200);
      expect(res.body.cancelacion).toEqual({ aplicoCobro: true, monto: null });
      expect(notificador.servicioCancelado).toHaveBeenCalledWith({ servicioId: ID, conductorId: 'c-1' });
    });

    it.each(['conductor_asignado', 'en_camino_recogida'])('con estado «%s» también se cancela', async (estado) => {
      mem.sembrar('cli-1', 48 * MS_HORA, estado, ID);
      expect((await cancelar(ID)).status).toBe(200);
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

    it('lista y detalle NO exponen el cobro ni el monto ni la cancelación', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      await cancelar(ID);
      const detalle = await request(app.getHttpServer())
        .get(`/servicios/${ID}`)
        .set('Authorization', `Bearer ${await emitirToken(llave, 'cliente')}`);
      const texto = JSON.stringify(detalle.body);
      for (const clave of ['cancelacion', 'cobro_desplazamiento', 'monto_cobro', 'aplicoCobro', 'monto']) {
        expect(texto).not.toContain(clave);
      }
    });

    it('con la identidad SIN verificar también se cancela (una persona siempre puede cancelar lo suyo)', async () => {
      mem.sembrar('cli-3', 48 * MS_HORA, 'solicitado', ID);
      expect((await cancelar(ID, undefined, 'cliente', 'user-3')).status).toBe(200);
    });

    it('con un documento pendiente de re-aceptar SÍ cancela (decisión de la HU29: ya no hay 403 de políticas)', async () => {
      await app.close();
      await iniciar(reposLegalFalsos());
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      const res = await cancelar(ID);
      expect(res.status).toBe(200);
      expect(res.body.estado).toBe('cancelado');
    });
  });

  describe('reintento seguro', () => {
    it('cancelar dos veces → 200 las dos, con lo guardado y sin avisar dos veces al conductor', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      const primera = await cancelar(ID);
      const segunda = await cancelar(ID);
      expect(primera.status).toBe(200);
      expect(segunda.status).toBe(200);
      expect(segunda.body.estado).toBe('cancelado');
      expect(segunda.body.cancelacion).toEqual({ aplicoCobro: false, monto: null });
      expect(notificador.servicioCancelado).not.toHaveBeenCalled();
    });

    it('un servicio ya cancelado devuelve 200 aunque se envíe una cotización distinta (no se compara)', async () => {
      mem.sembrar('cli-1', MS_HORA / 2, 'cancelado', ID);
      const res = await cancelar(ID, { cotizacion: { aplicaCobro: true, monto: 5000 } });
      expect(res.status).toBe(200);
    });
  });

  describe('409', () => {
    it('cambió la bandera o el monto → CANCELACION_CAMBIO con la cotización nueva y sin cancelar', async () => {
      mem.sembrar('cli-1', MS_HORA, 'conductor_asignado', ID);
      cancelacion.cancelar.mockResolvedValueOnce({ tipo: 'cambio_cotizacion', cotizacion: COTIZACION_CON_COBRO });
      const res = await cancelar(ID, { cotizacion: { aplicaCobro: false, monto: null } });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('CANCELACION_CAMBIO');
      expect(res.body.message).toBe('El costo de cancelar cambió. Revísalo y confirma de nuevo');
      expect(res.body.cotizacion).toEqual(COTIZACION_CON_COBRO);
      expect(mem.estado.servicios.get(ID)?.estado).toBe('conductor_asignado');
      expect(notificador.servicioCancelado).not.toHaveBeenCalled();
    });

    it('el servicio ya avanzó → SERVICIO_YA_AVANZO (código distinto del anterior)', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'inspeccion_inicial', ID);
      const res = await cancelar(ID, { cotizacion: { aplicaCobro: false, monto: null } });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SERVICIO_YA_AVANZO');
      expect(res.body.message).toBe('El servicio ya avanzó y no se puede cancelar');
      expect(res.body.code).not.toBe('CANCELACION_CAMBIO');
    });

    it('carrera: la base responde «ya avanzó» entre la lectura y el UPDATE → 409 SERVICIO_YA_AVANZO', async () => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'en_camino_recogida', ID);
      cancelacion.cancelar.mockRejectedValueOnce(
        new ConflictException({ message: 'El servicio ya avanzó y no se puede cancelar', code: 'SERVICIO_YA_AVANZO' }),
      );
      expect((await cancelar(ID)).body.code).toBe('SERVICIO_YA_AVANZO');
    });
  });

  describe('validación del cuerpo', () => {
    it.each([
      ['un campo extra (precio)', { precio: 1 }],
      ['un cobro enviado por el cliente', { cobro: true }],
      ['monto cero (la tarifa 0 no existe)', { cotizacion: { aplicaCobro: true, monto: 0 } }],
      ['monto en texto', { cotizacion: { aplicaCobro: true, monto: '8000' } }],
      ['sin monto', { cotizacion: { aplicaCobro: true } }],
    ])('400 con %s y no llega a la base', async (_caso, cuerpo) => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      const res = await cancelar(ID, cuerpo);
      expect(res.status).toBe(400);
      expect(cancelacion.cancelar).not.toHaveBeenCalled();
    });

    it('identificador mal formado → 400 «Identificador no válido»', async () => {
      const res = await cancelar('no-es-un-uuid');
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Identificador no válido');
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
      expect(mem.estado.servicios.get(ID)?.estado).toBe('solicitado');
    });

    it.each(['conductor', 'admin'] as const)('403 para el rol %s y no llega a la base', async (rol) => {
      mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
      const res = await cancelar(ID, undefined, rol);
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ statusCode: 403, message: 'No tienes permiso para esta acción' });
      expect(cancelacion.cancelar).not.toHaveBeenCalled();
    });

    it('403 si la cuenta aún no tiene rol', async () => {
      const res = await cancelar(ID, undefined, null);
      expect(res.status).toBe(403);
      expect(res.body.message).toBe('Completa tu registro para continuar');
    });

    it('403 si es cliente pero todavía no tiene perfil', async () => {
      mem.estado.clientes.delete('user-1');
      expect((await cancelar(ID)).status).toBe(403);
      expect(cancelacion.cancelar).not.toHaveBeenCalled();
    });

    it('401 sin token', async () => {
      const res = await request(app.getHttpServer()).post(`/servicios/${ID}/cancelar`);
      expect(res.status).toBe(401);
      expect(cancelacion.cancelar).not.toHaveBeenCalled();
    });
  });

  // EstadoCuentaGuard (HU33, fail-closed): ni el perfil ni la base se consultan.
  describe('guards globales', () => {
    it.each(CASOS_CUENTA_BLOQUEADA.map((c) => [c.nombre, c] as const))(
      'cuenta %s → error de siempre y no se cancela nada',
      async (_nombre, caso) => {
        mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
        caso.preparar(estadoCuenta.estadoDe);
        const res = await cancelar(ID);
        expect(res.status).toBe(caso.status);
        if (caso.code) expect(res.body.code).toBe(caso.code);
        expect(mem.repo.buscarClientePorUsuario).not.toHaveBeenCalled();
        expect(cancelacion.cancelar).not.toHaveBeenCalled();
        expect(mem.estado.servicios.get(ID)?.estado).toBe('solicitado');
      },
    );
  });

  it('un error inesperado → 500 con mensaje fijo, sin detalles de la base', async () => {
    mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
    cancelacion.cancelar.mockRejectedValueOnce(new Error('No se pudo cancelar el servicio (código 57014)'));
    const res = await cancelar(ID);
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('57014');
  });
});
