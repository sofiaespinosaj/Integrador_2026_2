import { readFileSync } from 'node:fs';
import { ESTADOS_NO_ACTIVOS, REGLAS_SOLICITUD, esHoraRecogidaValida, type ReglasSolicitud } from './reglas-solicitud.js';

interface Caso {
  nombre: string;
  ahoraUtc: string;
  instanteUtc: string;
  valido: boolean;
}
interface Tabla {
  reglasSupuestas: Pick<
    ReglasSolicitud,
    'zonaHoraria' | 'utcOffsetMinutos' | 'plazoMinimoMinutos' | 'horizonteDias' | 'franjaMinutos' | 'diasHabiles' | 'horario'
  >;
  casos: Caso[];
}

// La misma tabla la lee la app (frontend/src/features/servicios/domain/horario.test.ts).
const tabla = JSON.parse(
  readFileSync(new URL('../../../../specs/HU06-solicitud-servicio/casos-hora-recogida.json', import.meta.url), 'utf8'),
) as Tabla;

describe('reglas de la solicitud', () => {
  it('las constantes coinciden con las reglas que supone la tabla de casos (si cambian, hay que actualizar la tabla)', () => {
    for (const [clave, valor] of Object.entries(tabla.reglasSupuestas)) {
      expect(REGLAS_SOLICITUD[clave as keyof ReglasSolicitud], clave).toEqual(valor);
    }
  });

  it('los estados que no cuentan como activos son finalizado y cancelado', () => {
    expect([...ESTADOS_NO_ACTIVOS]).toEqual(['servicio_finalizado', 'cancelado']);
  });
});

describe('esHoraRecogidaValida con la tabla compartida', () => {
  it('la tabla tiene al menos 20 casos, válidos e inválidos', () => {
    expect(tabla.casos.length).toBeGreaterThanOrEqual(20);
    expect(tabla.casos.some((c) => c.valido)).toBe(true);
    expect(tabla.casos.some((c) => !c.valido)).toBe(true);
  });

  it.each(tabla.casos.map((c) => [c.nombre, c] as const))('%s', (_nombre, caso) => {
    const resultado = esHoraRecogidaValida(
      new Date(caso.instanteUtc),
      new Date(caso.ahoraUtc),
      tabla.reglasSupuestas as ReglasSolicitud,
    );
    expect(resultado).toBe(caso.valido);
  });

  it('usa por defecto las reglas del backend', () => {
    const ahora = new Date('2026-10-06T19:10:00.000Z');
    expect(esHoraRecogidaValida(new Date('2026-10-07T12:00:00.000Z'), ahora)).toBe(true);
    expect(esHoraRecogidaValida(new Date('2026-10-07T12:00:00.500Z'), ahora)).toBe(false);
  });

  it('rechaza fechas inválidas', () => {
    const ahora = new Date('2026-10-06T19:10:00.000Z');
    expect(esHoraRecogidaValida(new Date('no es una fecha'), ahora)).toBe(false);
    expect(esHoraRecogidaValida(new Date('2026-10-07T12:00:00.000Z'), new Date('no es una fecha'))).toBe(false);
  });

  it('no depende de la zona horaria del servidor (usa UTC-5 fijo)', () => {
    const ahora = new Date('2026-10-06T19:10:00.000Z');
    const original = process.env.TZ;
    try {
      for (const tz of ['UTC', 'Asia/Tokyo', 'America/Los_Angeles']) {
        process.env.TZ = tz;
        expect(esHoraRecogidaValida(new Date('2026-10-07T12:00:00.000Z'), ahora), tz).toBe(true);
        expect(esHoraRecogidaValida(new Date('2026-10-07T11:30:00.000Z'), ahora), tz).toBe(false);
      }
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });
});
