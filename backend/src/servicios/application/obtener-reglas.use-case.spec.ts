import type { Reloj } from '../domain/reloj.js';
import { REGLAS_SOLICITUD } from '../domain/reglas-solicitud.js';
import { ObtenerReglasUseCase } from './obtener-reglas.use-case.js';

describe('ObtenerReglasUseCase', () => {
  const reloj = (iso: string): Reloj => ({ ahora: () => new Date(iso) });

  it('devuelve la hora del servidor en UTC con la «Z»', () => {
    const r = new ObtenerReglasUseCase(reloj('2026-10-06T19:10:03.412Z')).execute();
    expect(r.ahoraUtc).toBe('2026-10-06T19:10:03.412Z');
  });

  it('devuelve las reglas del backend, sin referencias compartidas con las constantes', () => {
    const r = new ObtenerReglasUseCase(reloj('2026-10-06T19:10:00.000Z')).execute();
    expect(r).toEqual({
      ahoraUtc: '2026-10-06T19:10:00.000Z',
      zonaHoraria: 'America/Bogota',
      utcOffsetMinutos: -300,
      plazoMinimoMinutos: 120,
      horizonteDias: 14,
      franjaMinutos: 30,
      diasHabiles: [1, 2, 3, 4, 5, 6],
      horario: { desde: '07:00', hasta: '17:00' },
      maxActivas: 3,
      direccion: { min: 5, max: 200 },
      indicacionesMax: 500,
      notasMax: 300,
    });
    r.diasHabiles.push(0);
    expect(REGLAS_SOLICITUD.diasHabiles).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
