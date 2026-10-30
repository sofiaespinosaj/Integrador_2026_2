import { Logger } from '@nestjs/common';
import type { PagosRepositorio } from '../domain/pago.js';
import type { SincronizarPagoService } from '../application/sincronizar-pago.service.js';
import { ConciliacionPagosCron, LOTE_CONCILIACION } from './conciliacion-pagos.cron.js';

function crear(intentos: unknown[] = [{ id: 'i1' }]) {
  const repo = { listarIntentosPendientesGlobal: vi.fn().mockResolvedValue(intentos) } as unknown as PagosRepositorio;
  const sincronizar = { sincronizarIntentos: vi.fn().mockResolvedValue(undefined) } as unknown as SincronizarPagoService;
  return { cron: new ConciliacionPagosCron(repo, sincronizar), repo, sincronizar };
}

describe('ConciliacionPagosCron', () => {
  it('sincroniza un lote de intentos pendientes', async () => {
    const { cron, repo, sincronizar } = crear();
    await cron.conciliar();
    expect(repo.listarIntentosPendientesGlobal).toHaveBeenCalledWith(LOTE_CONCILIACION);
    expect(sincronizar.sincronizarIntentos).toHaveBeenCalledWith([{ id: 'i1' }]);
  });

  it('sin pendientes no consulta la pasarela', async () => {
    const { cron, sincronizar } = crear([]);
    await cron.conciliar();
    expect(sincronizar.sincronizarIntentos).not.toHaveBeenCalled();
  });

  it('dos pasadas a la vez no se solapan', async () => {
    const { cron, sincronizar } = crear();
    let terminar: () => void = () => undefined;
    vi.mocked(sincronizar.sincronizarIntentos).mockReturnValueOnce(new Promise<void>((r) => (terminar = r)));
    const primera = cron.conciliar();
    await cron.conciliar();
    terminar();
    await primera;
    expect(sincronizar.sincronizarIntentos).toHaveBeenCalledTimes(1);
  });

  it('un error de la base no tumba el cron y la siguiente pasada corre', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { cron, repo, sincronizar } = crear();
    vi.mocked(repo.listarIntentosPendientesGlobal).mockRejectedValueOnce(new Error('caída'));
    await expect(cron.conciliar()).resolves.toBeUndefined();
    await cron.conciliar();
    expect(sincronizar.sincronizarIntentos).toHaveBeenCalledTimes(1);
  });
});
