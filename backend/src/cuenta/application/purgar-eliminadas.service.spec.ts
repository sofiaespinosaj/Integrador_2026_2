import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { CuentaRepository } from './cuenta.repository.js';
import { PurgarEliminadasService } from './purgar-eliminadas.service.js';

const config = (valor?: string) => ({ get: () => valor }) as unknown as ConfigService;

describe('PurgarEliminadasService', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
  });

  it('por omisión purga las marcas de más de 8 días (JWT máximo de 7 días + 1)', async () => {
    const repo = { purgarEliminadas: vi.fn().mockResolvedValue(3) };
    const service = new PurgarEliminadasService(repo as unknown as CuentaRepository, config());
    await expect(service.ejecutar()).resolves.toEqual({ purgadas: 3 });
    expect(repo.purgarEliminadas).toHaveBeenCalledWith(8);
  });

  it('usa CUENTA_MARCA_DIAS cuando está configurado', async () => {
    const repo = { purgarEliminadas: vi.fn().mockResolvedValue(0) };
    await new PurgarEliminadasService(repo as unknown as CuentaRepository, config('2')).ejecutar();
    expect(repo.purgarEliminadas).toHaveBeenCalledWith(2);
  });

  it.each(['0', '-1', '1.5', 'abc'])('CUENTA_MARCA_DIAS = %s es inválido y el servicio no arranca', (valor) => {
    const repo = { purgarEliminadas: vi.fn() };
    expect(() => new PurgarEliminadasService(repo as unknown as CuentaRepository, config(valor))).toThrow(
      'CUENTA_MARCA_DIAS debe ser un número entero de días mayor que 0',
    );
  });
});
