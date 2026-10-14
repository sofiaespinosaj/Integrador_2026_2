import { describe, expect, it } from 'vitest';
import { SECUENCIA_ACTIVA } from '@/features/home/domain/progreso';
import { NOMBRES_ESTADO } from '@/features/servicios/domain/estados';
import { construirLineaDeTiempo, textoActualizado, textoHora } from './lineaDeTiempo';
import type { EventoTraza, LineaDeTiempo } from './tipos';

// 14:00 UTC = 9:00 a. m. en Bogotá.
const hora = (minutos: number) => new Date(Date.UTC(2026, 9, 7, 14, minutos)).toISOString();
const ev = (estado: string, minutos: number): EventoTraza => ({ estado, fechaHora: hora(minutos) });
// Historial completo y ordenado hasta el estado `hasta` (inclusive), un evento por minuto.
const historialHasta = (hasta: string) =>
  SECUENCIA_ACTIVA.slice(0, SECUENCIA_ACTIVA.indexOf(hasta) + 1).map((e, i) => ev(e, i));

const situaciones = (l: LineaDeTiempo) => l.hitos.map((h) => h.situacion);
const textoDe = (l: LineaDeTiempo) => JSON.stringify(l);

describe('construirLineaDeTiempo · los 12 estados', () => {
  it.each(SECUENCIA_ACTIVA.map((estado, i) => [estado, i] as const))(
    'estado activo %s (posición %i): anteriores completados, él actual, el resto pendiente',
    (estado, i) => {
      const l = construirLineaDeTiempo(estado, historialHasta(estado));
      expect(l.hitos).toHaveLength(10);
      expect(l.cierre).toBeNull();
      expect(situaciones(l)).toEqual(
        SECUENCIA_ACTIVA.map((_, j) => (j < i ? 'completado' : j === i ? 'actual' : 'pendiente')),
      );
      expect(l.hitos.map((h) => h.estado)).toEqual([...SECUENCIA_ACTIVA]);
      // Completados y actual traen su hora; los pendientes, ninguna.
      l.hitos.forEach((h, j) => expect(h.hora !== null).toBe(j <= i));
    },
  );

  it('los nombres salen de NOMBRES_ESTADO', () => {
    const l = construirLineaDeTiempo('solicitado', historialHasta('solicitado'));
    expect(l.hitos.map((h) => h.nombre)).toEqual(SECUENCIA_ACTIVA.map((e) => NOMBRES_ESTADO[e]));
  });

  it('servicio_finalizado: los 10 completados y el cierre «Finalizado» con su hora', () => {
    const eventos = [...historialHasta('vehiculo_entregado'), ev('servicio_finalizado', 30)];
    const l = construirLineaDeTiempo('servicio_finalizado', eventos);
    expect(situaciones(l)).toEqual(Array(10).fill('completado'));
    expect(l.cierre).toEqual({ estado: 'servicio_finalizado', nombre: 'Finalizado', hora: textoHora(hora(30)) });
  });

  it('cancelado: hasta el último hito alcanzado como completado, ninguno actual, y cierre «Cancelado»', () => {
    const eventos = [...historialHasta('en_camino_recogida'), ev('cancelado', 20)];
    const l = construirLineaDeTiempo('cancelado', eventos);
    expect(situaciones(l)).toEqual([
      'completado',
      'completado',
      'completado',
      ...Array(7).fill('pendiente'),
    ]);
    expect(l.cierre).toEqual({ estado: 'cancelado', nombre: 'Cancelado', hora: textoHora(hora(20)) });
  });

  it('cancelado sin hitos en el historial: todo pendiente y el cierre', () => {
    const l = construirLineaDeTiempo('cancelado', [ev('cancelado', 0)]);
    expect(situaciones(l)).toEqual(Array(10).fill('pendiente'));
    expect(l.cierre?.estado).toBe('cancelado');
  });

  it('estado desconocido: ningún hito actual ni completado, sin cierre, y no rompe', () => {
    const l = construirLineaDeTiempo('inventado', historialHasta('lavado_en_proceso'));
    expect(situaciones(l)).toEqual(Array(10).fill('pendiente'));
    expect(l.hitos.every((h) => h.hora === null)).toBe(true);
    expect(l.cierre).toBeNull();
  });
});

describe('construirLineaDeTiempo · historiales raros', () => {
  it('un salto del admin: el hito saltado queda completado SIN hora (nunca inventada)', () => {
    const eventos = [ev('solicitado', 0), ev('conductor_asignado', 1), ev('inspeccion_inicial', 2)];
    const l = construirLineaDeTiempo('inspeccion_inicial', eventos);
    expect(l.hitos[2]).toMatchObject({ estado: 'en_camino_recogida', situacion: 'completado', hora: null });
    expect(l.hitos[3]).toMatchObject({ situacion: 'actual', hora: textoHora(hora(2)) });
    expect(l.hitos[1].hora).toBe(textoHora(hora(1)));
  });

  it('un retroceso del admin: los pendientes no muestran la hora vieja y el completado usa la del ÚLTIMO evento', () => {
    const eventos = [
      ev('solicitado', 0),
      ev('conductor_asignado', 1),
      ev('en_camino_recogida', 2),
      ev('inspeccion_inicial', 3),
      ev('en_camino_recogida', 10), // corrección hacia atrás
      ev('conductor_asignado', 20), // otra corrección
    ];
    const l = construirLineaDeTiempo('conductor_asignado', eventos);
    expect(situaciones(l).slice(0, 5)).toEqual(['completado', 'actual', 'pendiente', 'pendiente', 'pendiente']);
    expect(l.hitos[1].hora).toBe(textoHora(hora(20)));
    expect(l.hitos[2].hora).toBeNull();
    expect(l.hitos[3].hora).toBeNull();
  });

  it('historial vacío: el actual y los anteriores quedan sin hora, sin fallar', () => {
    const l = construirLineaDeTiempo('en_camino_recogida', []);
    expect(situaciones(l).slice(0, 4)).toEqual(['completado', 'completado', 'actual', 'pendiente']);
    expect(l.hitos.every((h) => h.hora === null)).toBe(true);
  });

  it.each([['vacío', ''], ['no es una fecha', 'ayer']])('evento con fecha %s: queda sin hora', (_c, fechaHora) => {
    const l = construirLineaDeTiempo('conductor_asignado', [ev('solicitado', 0), { estado: 'conductor_asignado', fechaHora }]);
    expect(l.hitos[1]).toMatchObject({ situacion: 'actual', hora: null });
    expect(l.hitos[0].hora).not.toBeNull();
  });

  it('un evento de un estado desconocido en el historial se ignora', () => {
    const l = construirLineaDeTiempo('cancelado', [ev('solicitado', 0), ev('raro', 1), ev('cancelado', 2)]);
    expect(situaciones(l)[0]).toBe('completado');
    expect(situaciones(l)[1]).toBe('pendiente');
  });
});

describe('RNF-01 · nunca «NaN», «undefined» ni «null» en lo producido', () => {
  const casos: [string, string, EventoTraza[]][] = [
    ['activo completo', 'lavado_en_proceso', historialHasta('lavado_en_proceso')],
    ['activo sin historial', 'lavado_en_proceso', []],
    ['evento con fecha inválida', 'solicitado', [{ estado: 'solicitado', fechaHora: 'NaN' }]],
    ['finalizado sin historial', 'servicio_finalizado', []],
    ['cancelado sin historial', 'cancelado', []],
    ['desconocido', 'x', []],
    ['estado vacío', '', []],
  ];
  it.each(casos)('%s', (_c, estado, eventos) => {
    const texto = textoDe(construirLineaDeTiempo(estado, eventos));
    // Las horas ausentes son el valor JSON null (propiedad `hora`), no el texto «null» pintado.
    expect(texto).not.toMatch(/NaN|undefined/);
    const l = construirLineaDeTiempo(estado, eventos);
    for (const h of [...l.hitos, ...(l.cierre ? [l.cierre] : [])]) {
      expect(h.hora === null || (typeof h.hora === 'string' && h.hora !== '' && !/NaN|undefined|null/.test(h.hora))).toBe(true);
    }
  });
});

describe('textoHora', () => {
  it('muestra la hora de Bogotá (UTC-5)', () => {
    expect(textoHora('2026-10-07T14:00:00.000Z')).toBe('mié 7 oct · 9:00 a. m.');
  });
  it.each([[''], [null], [undefined], ['no es fecha']])('%s → null', (valor) => {
    expect(textoHora(valor as string)).toBeNull();
  });
});

describe('textoActualizado', () => {
  it('«Actualizado a las …» con la hora de Bogotá del servidor', () => {
    expect(textoActualizado('2026-10-07T20:45:00.000Z')).toBe('Actualizado a las 3:45 p. m.');
    expect(textoActualizado('2026-10-07T17:05:00.000Z')).toBe('Actualizado a las 12:05 p. m.');
  });
  it.each([[''], [null], [undefined], ['no es fecha']])('%s → null', (valor) => {
    expect(textoActualizado(valor as string)).toBeNull();
  });
});
