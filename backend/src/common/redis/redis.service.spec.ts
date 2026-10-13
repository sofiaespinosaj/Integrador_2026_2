import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { RedisService } from './redis.service.js';

describe('RedisService', () => {
  let service: RedisService;
  let configService: ConfigService;

  beforeEach(() => {
    configService = {
      get: vi.fn().mockReturnValue('redis://127.0.0.1:6379'),
    } as unknown as ConfigService;
    service = new RedisService(configService);
  });

  it('debe inicializarse correctamente', () => {
    expect(service).toBeDefined();
  });

  it('acquireWinnerLock adquiere lock si no hay ganador previo (fallback en memoria)', async () => {
    const servicioId = 'svc-123';
    const conductorId1 = 'cond-1';
    const conductorId2 = 'cond-2';

    const gano1 = await service.acquireWinnerLock(servicioId, conductorId1, 120);
    expect(gano1).toBe(true);

    // Segundo intento con otro conductor para el mismo servicio debe fallar
    const gano2 = await service.acquireWinnerLock(servicioId, conductorId2, 120);
    expect(gano2).toBe(false);
  });

  it('releaseWinnerLock libera el lock para reintento', async () => {
    const servicioId = 'svc-456';
    const conductorId1 = 'cond-1';
    const conductorId2 = 'cond-2';

    await service.acquireWinnerLock(servicioId, conductorId1, 120);
    await service.releaseWinnerLock(servicioId);

    const gano2 = await service.acquireWinnerLock(servicioId, conductorId2, 120);
    expect(gano2).toBe(true);
  });

  it('saveOffers guarda candidatos y hasActiveOffer verifica vigencia', async () => {
    const servicioId = 'svc-789';
    const candidatos = ['c1', 'c2', 'c3'];

    expect(await service.hasActiveOffer(servicioId)).toBe(false);

    await service.saveOffers(servicioId, candidatos, 120);
    expect(await service.hasActiveOffer(servicioId)).toBe(true);

    const guardados = await service.getOffers(servicioId);
    expect(guardados).toEqual(candidatos);
  });

  it('addAlreadyNotified y getAlreadyNotified manejan conjunto de excluidos', async () => {
    const servicioId = 'svc-notif';
    await service.addAlreadyNotified(servicioId, ['c1', 'c2']);
    await service.addAlreadyNotified(servicioId, ['c2', 'c3']);

    const notificados = await service.getAlreadyNotified(servicioId);
    expect(notificados).toContain('c1');
    expect(notificados).toContain('c2');
    expect(notificados).toContain('c3');
  });

  it('removeConductorFromOffer excluye a un conductor al rechazar', async () => {
    const servicioId = 'svc-rem';
    await service.saveOffers(servicioId, ['c1', 'c2', 'c3'], 120);
    await service.removeConductorFromOffer(servicioId, 'c2');

    const restantes = await service.getOffers(servicioId);
    expect(restantes).toEqual(['c1', 'c3']);
  });

  it('clearServicio elimina todas las llaves del servicio', async () => {
    const servicioId = 'svc-clear';
    await service.saveOffers(servicioId, ['c1'], 120);
    await service.acquireWinnerLock(servicioId, 'c1', 120);
    await service.addAlreadyNotified(servicioId, ['c1']);

    await service.clearServicio(servicioId);

    expect(await service.hasActiveOffer(servicioId)).toBe(false);
    expect(await service.getOffers(servicioId)).toEqual([]);
  });
});
