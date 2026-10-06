import { Logger } from '@nestjs/common';
import type { PurgarEliminadasService } from './application/purgar-eliminadas.service.js';
import type { ReintentarDiditService } from './application/reintentar-didit.service.js';
import { CuentaScheduler } from './cuenta.scheduler.js';

function preparar() {
  const didit = { ejecutar: vi.fn().mockResolvedValue({}) };
  const purga = { ejecutar: vi.fn().mockResolvedValue({}) };
  const scheduler = new CuentaScheduler(didit as unknown as ReintentarDiditService, purga as unknown as PurgarEliminadasService);
  return { didit, purga, scheduler };
}

describe('CuentaScheduler', () => {
  let error: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  it('corre el reintento de Didit y después la purga', async () => {
    const { scheduler, didit, purga } = preparar();
    await scheduler.correr();
    expect(didit.ejecutar).toHaveBeenCalledTimes(1);
    expect(purga.ejecutar).toHaveBeenCalledTimes(1);
  });

  it('si el reintento de Didit falla, igual purga y no lanza (no tumba el arranque)', async () => {
    const { scheduler, didit, purga } = preparar();
    didit.ejecutar.mockRejectedValue(new Error('sin red'));
    await expect(scheduler.correr()).resolves.toBeUndefined();
    expect(purga.ejecutar).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('al arrancar corre sin esperar (la API no se bloquea)', async () => {
    const { scheduler, didit } = preparar();
    scheduler.onApplicationBootstrap();
    await new Promise((r) => setTimeout(r, 0));
    expect(didit.ejecutar).toHaveBeenCalled();
  });
});
