import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INTERVALO_RECORDATORIO_MS, iniciarRecordatorio } from './recordatorio';

// HU15 · T38 · RH15-36, RH15-37, RH15-67. El recordatorio al cliente cada 10 minutos CON LA APP ABIERTA: un temporizador (nunca el reloj del teléfono). Cada
// vuelta vuelve a preguntar al servidor si sigue pendiente; si ya respondió, se detiene solo. Se detiene al salir y no se pisa a sí mismo.
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const MIN = 60_000;

function armar(sigue: () => Promise<boolean> = async () => true) {
  const hayPendiente = vi.fn(sigue);
  const alRecordar = vi.fn();
  const parar = iniciarRecordatorio({ hayPendiente, alRecordar });
  return { hayPendiente, alRecordar, parar };
}

describe('iniciarRecordatorio', () => {
  it('el intervalo es de 10 minutos', () => {
    expect(INTERVALO_RECORDATORIO_MS).toBe(10 * MIN);
  });

  it('NO recuerda al abrir: el primer recordatorio sale a los 10 minutos, no antes', async () => {
    const { alRecordar, hayPendiente, parar } = armar();
    await vi.advanceTimersByTimeAsync(10 * MIN - 1);
    expect(alRecordar).not.toHaveBeenCalled();
    expect(hayPendiente).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(hayPendiente).toHaveBeenCalledTimes(1);
    expect(alRecordar).toHaveBeenCalledTimes(1);
    parar();
  });

  it('sigue recordando cada 10 minutos mientras el reporte esté pendiente', async () => {
    const { alRecordar, parar } = armar();
    await vi.advanceTimersByTimeAsync(35 * MIN);
    expect(alRecordar).toHaveBeenCalledTimes(3);
    parar();
  });

  it('si el servidor dice que ya no está pendiente, no recuerda y SE DETIENE solo (no deja temporizadores)', async () => {
    const { alRecordar, hayPendiente, parar } = armar(async () => false);
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(hayPendiente).toHaveBeenCalledTimes(1);
    expect(alRecordar).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60 * MIN);
    expect(hayPendiente).toHaveBeenCalledTimes(1);
    parar();
  });

  it('un fallo al preguntar (sin conexión) no recuerda, no se detiene y vuelve a intentar a los 10 minutos', async () => {
    const consultas = vi.fn().mockRejectedValueOnce(new Error('sin red')).mockResolvedValue(true);
    const alRecordar = vi.fn();
    const parar = iniciarRecordatorio({ hayPendiente: consultas, alRecordar });
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(alRecordar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(alRecordar).toHaveBeenCalledTimes(1);
    parar();
  });

  it('al detenerla (salir de la pantalla) cancela el temporizador y no recuerda aunque la consulta siga en vuelo', async () => {
    let resolver: (v: boolean) => void = () => undefined;
    const alRecordar = vi.fn();
    const parar = iniciarRecordatorio({ hayPendiente: () => new Promise<boolean>((ok) => (resolver = ok)), alRecordar });
    await vi.advanceTimersByTimeAsync(10 * MIN);
    parar();
    resolver(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(alRecordar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60 * MIN);
    expect(alRecordar).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('detenerla antes del primer recordatorio cancela el temporizador; detenerla dos veces no falla', () => {
    const { parar } = armar();
    expect(vi.getTimerCount()).toBe(1);
    parar();
    expect(vi.getTimerCount()).toBe(0);
    expect(() => parar()).not.toThrow();
  });

  it('la siguiente vuelta se programa DESPUÉS de responder la anterior (no se pisan las consultas)', async () => {
    let resolver: (v: boolean) => void = () => undefined;
    const hayPendiente = vi.fn(() => new Promise<boolean>((ok) => (resolver = ok)));
    const parar = iniciarRecordatorio({ hayPendiente, alRecordar: vi.fn() });
    await vi.advanceTimersByTimeAsync(10 * MIN);
    await vi.advanceTimersByTimeAsync(30 * MIN);
    expect(hayPendiente).toHaveBeenCalledTimes(1);
    resolver(true);
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(hayPendiente).toHaveBeenCalledTimes(2);
    parar();
  });

  it('un error en alRecordar no mata el recordatorio', async () => {
    let n = 0;
    const parar = iniciarRecordatorio({
      hayPendiente: async () => true,
      alRecordar: () => {
        n += 1;
        if (n === 1) throw new Error('falló la pantalla');
      },
    });
    await vi.advanceTimersByTimeAsync(20 * MIN);
    expect(n).toBe(2);
    parar();
  });
});
