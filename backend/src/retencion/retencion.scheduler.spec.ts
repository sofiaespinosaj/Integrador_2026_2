import { Logger } from '@nestjs/common';
import type { RetencionBiometricosService } from './application/retencion-biometricos.service.js';
import { RetencionScheduler } from './retencion.scheduler.js';

describe('RetencionScheduler', () => {
  afterEach(() => vi.restoreAllMocks());

  it('corre la retención al arrancar la API', async () => {
    const ejecutar = vi.fn().mockResolvedValue({ procesadas: 0, completas: 0, conError: 0 });
    new RetencionScheduler({ ejecutar } as unknown as RetencionBiometricosService).onApplicationBootstrap();
    await vi.waitFor(() => expect(ejecutar).toHaveBeenCalledTimes(1));
  });

  it('si la retención falla, lo registra sin romper (se reintenta la siguiente vez)', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const ejecutar = vi.fn().mockRejectedValue(new Error('No se pudieron leer las verificaciones vencidas (500)'));
    await expect(
      new RetencionScheduler({ ejecutar } as unknown as RetencionBiometricosService).correr(),
    ).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(
      'Retención: no se pudo ejecutar (No se pudieron leer las verificaciones vencidas (500))',
    );
  });
});
