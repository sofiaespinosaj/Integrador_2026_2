import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { MegapagosClient } from '../infrastructure/megapagos.client.js';
import type { VerificarPagoUseCase } from '../application/verificar-pago.use-case.js';
import type { ReintentarPagoUseCase } from '../application/reintentar-pago.use-case.js';
import type { ProcesarRetornoUseCase } from '../application/procesar-retorno.use-case.js';
import { DEEP_LINK_PAGO, PagosController } from './pagos.controller.js';

const SERVICIO_ID = '11111111-1111-4111-8111-111111111111';

function crear() {
  const megapagos = {
    obtenerBancosPSE: vi.fn().mockResolvedValue([{ bankCode: '1007', bankName: 'Bancolombia' }]),
  } as unknown as MegapagosClient;
  const verificar = { execute: vi.fn().mockResolvedValue({ estadoPago: 'pagado' }) } as unknown as VerificarPagoUseCase;
  const reintentar = { execute: vi.fn().mockResolvedValue({ pseURL: 'https://pse.test' }) } as unknown as ReintentarPagoUseCase;
  const retorno = {
    execute: vi.fn().mockResolvedValue({ servicioId: SERVICIO_ID, estado: 'pagado' }),
  } as unknown as ProcesarRetornoUseCase;
  return { controller: new PagosController(megapagos, verificar, reintentar, retorno), verificar, reintentar, retorno };
}

const cliente: AuthUser = { id: 'user-1', email: 'a@correo.test', role: 'cliente' };

describe('PagosController', () => {
  it('el deep link usa el esquema real de la app (frontend/app.json) y la ruta existe en la app', () => {
    const raiz = join(import.meta.dirname, '..', '..', '..', '..', 'frontend');
    const appJson = JSON.parse(readFileSync(join(raiz, 'app.json'), 'utf8')) as { expo: { scheme: string } };
    expect(DEEP_LINK_PAGO).toBe(`${appJson.expo.scheme}://pago-completado`);
    expect(() => readFileSync(join(raiz, 'src', 'app', 'pago-completado.tsx'))).not.toThrow();
  });

  it('el retorno sincroniza el idRequest y devuelve a la app con el estado y el servicio', async () => {
    const { controller, retorno } = crear();
    const html = await controller.retornoMegapagos('ABCDEF0123456789AB');
    expect(retorno.execute).toHaveBeenCalledWith('ABCDEF0123456789AB');
    expect(html).toContain(`${DEEP_LINK_PAGO}?estado=pagado&amp;servicioId=${SERVICIO_ID}`);
    expect(html).toContain('¡Pago aprobado!');
    expect(html).toContain('<meta http-equiv="refresh"');
    expect(html).not.toContain('<script');
  });

  it('el texto depende del estado: un pago rechazado no dice «aprobado»', async () => {
    const { controller, retorno } = crear();
    vi.mocked(retorno.execute).mockResolvedValue({ servicioId: SERVICIO_ID, estado: 'fallido' });
    const html = await controller.retornoMegapagosConQuery('ABCDEF0123456789AB');
    expect(html).toContain('Pago no aprobado');
    expect(html).not.toContain('aprobado!');
  });

  it('nada de lo que llega en la URL se escribe en la página', async () => {
    const { controller, retorno } = crear();
    vi.mocked(retorno.execute).mockResolvedValue({ servicioId: null, estado: 'desconocido' });
    const html = await controller.retornoMegapagos('"><script>alert(1)</script>');
    expect(html).not.toContain('alert(1)');
    expect(html).toContain(`${DEEP_LINK_PAGO}?estado=desconocido"`);
  });

  it('si la sincronización falla, la página igual devuelve a la app', async () => {
    const { controller, retorno } = crear();
    vi.mocked(retorno.execute).mockRejectedValue(new Error('caída'));
    const html = await controller.retornoMegapagos('ABCDEF0123456789AB');
    expect(html).toContain(`${DEEP_LINK_PAGO}?estado=desconocido`);
  });

  it('consulta y reintento delegan con el usuario y su rol', async () => {
    const { controller, verificar, reintentar } = crear();
    await controller.consultarEstadoPago(cliente, SERVICIO_ID);
    expect(verificar.execute).toHaveBeenCalledWith('user-1', SERVICIO_ID, 'cliente');
    await controller.reintentarPago(cliente, SERVICIO_ID, { metodoPago: 'pse', bancoCodigo: '1007' });
    expect(reintentar.execute).toHaveBeenCalledWith('user-1', SERVICIO_ID, { metodoPago: 'pse', bancoCodigo: '1007' }, 'cliente');
  });
});

// Reglas del código fuente que no deben romperse por descuido.
describe('PagosController (código)', () => {
  const codigo = readFileSync(join(import.meta.dirname, 'pagos.controller.ts'), 'utf8').replace(/\r\n/g, '\n');
  const bloque = (ruta: string) => {
    const inicio = codigo.indexOf(ruta);
    return codigo.slice(inicio, codigo.indexOf('async ', inicio));
  };

  it('solo los dos retornos son @Public; el resto exige rol cliente o admin', () => {
    expect(codigo.match(/@Public\(\)/g)).toHaveLength(2);
    expect(bloque("@Get('megapagos/retorno/:idRequest')")).toContain('@Public()');
    expect(bloque("@Get('megapagos/retorno')\n")).toContain('@Public()');
    expect(bloque("@Get('servicio/:id/estado')")).not.toContain('@Public()');
    expect(codigo).toContain("@Roles('cliente', 'admin')");
  });

  it('crear transacciones y consultar estado tienen su límite con nombre', () => {
    expect(bloque("@Post('servicio/:id/reintentar')")).toContain('@Throttle({ pagos_iniciar');
    for (const ruta of ["@Get('servicio/:id/estado')", "@Get('megapagos/retorno/:idRequest')"]) {
      expect(bloque(ruta)).toContain('@UseGuards(ThrottlerGuard)');
      expect(bloque(ruta)).toContain('@Throttle({ pagos_consulta');
    }
  });
});
