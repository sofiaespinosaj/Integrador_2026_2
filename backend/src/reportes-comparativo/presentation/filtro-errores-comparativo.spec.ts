import { describe, expect, it, vi } from 'vitest';
import { ErrorComparativo } from '../application/errores-comparativo.js';
import { FiltroErroresComparativo } from './filtro-errores-comparativo.js';

function ejecutar(error: ErrorComparativo) {
  const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
  new FiltroErroresComparativo().catch(error, { switchToHttp: () => ({ getResponse: () => res }) } as never);
  return res;
}

describe('HU19 · filtro de errores del reporte comparativo', () => {
  it('responde { statusCode, message, code } con el estado del error', () => {
    const res = ejecutar(new ErrorComparativo('PROHIBIDO'));
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ statusCode: 403, message: 'No tienes permiso para esta operación', code: 'PROHIBIDO' });
    expect(res.setHeader).not.toHaveBeenCalled();
  });

  it('conserva los datos extra (qué falta por auditar)', () => {
    const res = ejecutar(new ErrorComparativo('QUEDAN_SIN_AUDITAR', { propuestas: 2, angulosSinMarca: ['capo'] }));
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 409, code: 'QUEDAN_SIN_AUDITAR', propuestas: 2, angulosSinMarca: ['capo'] }));
  });

  it('el 429 lleva Retry-After', () => {
    const res = ejecutar(new ErrorComparativo('DEMASIADAS_PETICIONES', { esperaSegundos: 12 }));
    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', '12');
    expect(res.status).toHaveBeenCalledWith(429);
  });

  it('un Retry-After absurdo no se envía', () => {
    for (const espera of [Number.NaN, 'x', undefined]) {
      const res = ejecutar(new ErrorComparativo('DEMASIADAS_PETICIONES', { esperaSegundos: espera }));
      expect(res.setHeader).not.toHaveBeenCalled();
    }
  });
});
