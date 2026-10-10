import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { CASOS_CUENTA_BLOQUEADA } from './cuenta-guard.helpers.js';
import { emitirToken, estadoCuentaVacio, reposLegalFalsos } from './helpers.js';
import {
  cancelacionEnMemoria,
  COTIZACION_SIN_COBRO,
  levantarApp,
  MS_HORA,
  repositorioDetalleEnMemoria,
  type CancelacionEnMemoria,
  type RepositorioEnMemoria,
} from './servicios-detalle.helpers.js';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

// HU29: GET /servicios/:id/cancelacion (solo lectura) con la AppModule real y repositorios simulados.
describe('HU29 GET /servicios/:id/cancelacion (e2e)', () => {
  let app: INestApplication;
  let llave: CryptoKey;
  let mem: RepositorioEnMemoria;
  let cancelacion: CancelacionEnMemoria;
  let estadoCuenta: ReturnType<typeof estadoCuentaVacio>;

  const iniciar = async (legal?: ReturnType<typeof reposLegalFalsos>) => {
    mem = repositorioDetalleEnMemoria();
    cancelacion = cancelacionEnMemoria(mem);
    estadoCuenta = estadoCuentaVacio();
    ({ app, llave } = await levantarApp(mem.repo, legal, { cancelacion, estadoCuenta }));
  };
  beforeEach(() => iniciar());
  afterEach(() => app.close());

  const cotizar = async (id: string, role: Parameters<typeof emitirToken>[1] = 'cliente', sub = 'user-1') =>
    request(app.getHttpServer())
      .get(`/servicios/${id}/cancelacion`)
      .set('Authorization', `Bearer ${await emitirToken(llave, role, sub)}`);

  it('200 con la cotización de la base: tiempo restante, cobro, monto y hora del servidor', async () => {
    mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
    const res = await cotizar(ID);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(COTIZACION_SIN_COBRO);
    expect(cancelacion.cotizar).toHaveBeenCalledWith('user-1', ID);
  });

  it('con cobro y monto nulo devuelve monto null (nunca 0) para que la app diga «valor por definir»', async () => {
    mem.sembrar('cli-1', MS_HORA, 'conductor_asignado', ID);
    cancelacion.cotizar.mockResolvedValueOnce({ ...COTIZACION_SIN_COBRO, aplicaCobro: true, monto: null });
    const res = await cotizar(ID);
    expect(res.body.aplicaCobro).toBe(true);
    expect(res.body.monto).toBeNull();
  });

  it('con un servicio ya cancelado dice que no se puede cancelar', async () => {
    mem.sembrar('cli-1', 48 * MS_HORA, 'cancelado', ID);
    expect((await cotizar(ID)).body.estadoPermiteCancelar).toBe(false);
  });

  it('no escribe nada: ni cancela ni cambia el servicio', async () => {
    mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
    await cotizar(ID);
    expect(cancelacion.cancelar).not.toHaveBeenCalled();
    expect(mem.estado.servicios.get(ID)?.estado).toBe('solicitado');
  });

  it('404 con el MISMO cuerpo para un servicio ajeno y uno inexistente', async () => {
    mem.sembrar('cli-2', 48 * MS_HORA, 'solicitado', ID);
    const ajeno = await cotizar(ID);
    const inexistente = await cotizar('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    expect(ajeno.status).toBe(404);
    expect(inexistente.status).toBe(404);
    expect(ajeno.body).toEqual(inexistente.body);
  });

  it('identificador mal formado → 400 «Identificador no válido»', async () => {
    const res = await cotizar('no-es-un-uuid');
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Identificador no válido');
  });

  it('con un documento pendiente de re-aceptar SÍ cotiza (decisión de la HU29)', async () => {
    await app.close();
    await iniciar(reposLegalFalsos());
    mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
    expect((await cotizar(ID)).status).toBe(200);
  });

  it.each(['conductor', 'admin'] as const)('403 para el rol %s y no llega a la base', async (rol) => {
    const res = await cotizar(ID, rol);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ statusCode: 403, message: 'No tienes permiso para esta acción' });
    expect(cancelacion.cotizar).not.toHaveBeenCalled();
  });

  it('403 si es cliente pero todavía no tiene perfil', async () => {
    mem.estado.clientes.delete('user-1');
    expect((await cotizar(ID)).status).toBe(403);
    expect(cancelacion.cotizar).not.toHaveBeenCalled();
  });

  it('401 sin token', async () => {
    expect((await request(app.getHttpServer()).get(`/servicios/${ID}/cancelacion`)).status).toBe(401);
  });

  // EstadoCuentaGuard (HU33, fail-closed): ni el perfil ni la base se consultan.
  describe('guards globales', () => {
    it.each(CASOS_CUENTA_BLOQUEADA.map((c) => [c.nombre, c] as const))(
      'cuenta %s → error de siempre y no se consulta nada',
      async (_nombre, caso) => {
        caso.preparar(estadoCuenta.estadoDe);
        const res = await cotizar(ID);
        expect(res.status).toBe(caso.status);
        if (caso.code) expect(res.body.code).toBe(caso.code);
        expect(mem.repo.buscarClientePorUsuario).not.toHaveBeenCalled();
        expect(cancelacion.cotizar).not.toHaveBeenCalled();
      },
    );
  });

  it('un error inesperado → 500 con mensaje fijo, sin detalles de la base', async () => {
    mem.sembrar('cli-1', 48 * MS_HORA, 'solicitado', ID);
    cancelacion.cotizar.mockRejectedValueOnce(new Error('No se pudo cancelar el servicio (código 57014)'));
    const res = await cotizar(ID);
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('57014');
  });
});
