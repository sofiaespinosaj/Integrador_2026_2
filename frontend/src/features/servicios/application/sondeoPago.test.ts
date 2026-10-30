import { describe, expect, it, vi } from 'vitest';
import { sondearEstadoPago } from './sondeoPago';

const sinEspera = { esperar: vi.fn().mockResolvedValue(undefined) };

describe('sondearEstadoPago', () => {
  it('se detiene en el primer estado final', async () => {
    const consultar = vi
      .fn()
      .mockResolvedValueOnce({ estadoPago: 'pendiente' })
      .mockResolvedValueOnce({ estadoPago: 'pagado' });
    expect(await sondearEstadoPago(consultar, sinEspera)).toBe('pagado');
    expect(consultar).toHaveBeenCalledTimes(2);
  });

  it('agota los intentos y devuelve el último estado (pendiente), esperando entre consultas', async () => {
    const esperar = vi.fn().mockResolvedValue(undefined);
    const consultar = vi.fn().mockResolvedValue({ estadoPago: 'pendiente' });
    expect(await sondearEstadoPago(consultar, { intentos: 3, esperaMs: 2000, esperar })).toBe('pendiente');
    expect(consultar).toHaveBeenCalledTimes(3);
    expect(esperar).toHaveBeenCalledTimes(2);
    expect(esperar).toHaveBeenCalledWith(2000);
  });

  it('un error de red no corta el sondeo', async () => {
    const consultar = vi.fn().mockRejectedValueOnce(new Error('red')).mockResolvedValueOnce({ estadoPago: 'fallido' });
    expect(await sondearEstadoPago(consultar, sinEspera)).toBe('fallido');
  });

  it('sin ninguna respuesta devuelve null', async () => {
    expect(await sondearEstadoPago(vi.fn().mockRejectedValue(new Error('red')), sinEspera)).toBeNull();
  });
});
