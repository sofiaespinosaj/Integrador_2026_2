import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AsignacionService } from './asignacion.service.js';
import { RedisService } from '../../common/redis/redis.service.js';

describe('AsignacionService', () => {
  let service: AsignacionService;
  let redisMock: RedisService;

  beforeEach(() => {
    redisMock = {
      hasActiveOffer: vi.fn(),
      saveOffers: vi.fn(),
      addAlreadyNotified: vi.fn(),
      getAlreadyNotified: vi.fn(),
      acquireWinnerLock: vi.fn(),
      releaseWinnerLock: vi.fn(),
      removeConductorFromOffer: vi.fn(),
      clearServicio: vi.fn(),
    } as unknown as RedisService;

    service = new AsignacionService(redisMock);
  });

  it('iniciarOferta guarda oferta en Redis si no hay oferta activa', async () => {
    vi.mocked(redisMock.hasActiveOffer).mockResolvedValue(false);

    const res = await service.iniciarOferta('svc-1', ['c1', 'c2']);
    expect(res).toBe(true);
    expect(redisMock.saveOffers).toHaveBeenCalledWith('svc-1', ['c1', 'c2'], 120);
    expect(redisMock.addAlreadyNotified).toHaveBeenCalledWith('svc-1', ['c1', 'c2']);
  });

  it('iniciarOferta retorna false si ya hay oferta activa vigente', async () => {
    vi.mocked(redisMock.hasActiveOffer).mockResolvedValue(true);

    const res = await service.iniciarOferta('svc-1', ['c1']);
    expect(res).toBe(false);
    expect(redisMock.saveOffers).not.toHaveBeenCalled();
  });

  it('yaNotificados retorna conjunto de conductores notificados', async () => {
    vi.mocked(redisMock.getAlreadyNotified).mockResolvedValue(['c1', 'c2']);

    const set = await service.yaNotificados('svc-1');
    expect(set.has('c1')).toBe(true);
    expect(set.has('c2')).toBe(true);
    expect(set.has('c3')).toBe(false);
  });

  it('tryAcquireWinner delega a acquireWinnerLock de Redis', async () => {
    vi.mocked(redisMock.acquireWinnerLock).mockResolvedValue(true);

    const gano = await service.tryAcquireWinner('svc-1', 'c1');
    expect(gano).toBe(true);
    expect(redisMock.acquireWinnerLock).toHaveBeenCalledWith('svc-1', 'c1', 120);
  });

  it('revertirWinner libera el lock de Redis', async () => {
    await service.revertirWinner('svc-1');
    expect(redisMock.releaseWinnerLock).toHaveBeenCalledWith('svc-1');
  });

  it('rechazarOferta remueve el conductor y lo añade a notificados', async () => {
    await service.rechazarOferta('svc-1', 'c1');
    expect(redisMock.removeConductorFromOffer).toHaveBeenCalledWith('svc-1', 'c1');
    expect(redisMock.addAlreadyNotified).toHaveBeenCalledWith('svc-1', ['c1']);
  });

  it('limpiar invoca clearServicio en Redis', async () => {
    await service.limpiar('svc-1');
    expect(redisMock.clearServicio).toHaveBeenCalledWith('svc-1');
  });
});
