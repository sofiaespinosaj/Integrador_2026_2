import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { aHoraColombia, diasConFranjas, esFranjaValida, formatearFechaHora, formatearHora } from './horario';
import type { ReglasSolicitud } from './solicitud';

interface Tabla {
  reglasSupuestas: Pick<
    ReglasSolicitud,
    'zonaHoraria' | 'utcOffsetMinutos' | 'plazoMinimoMinutos' | 'horizonteDias' | 'franjaMinutos' | 'diasHabiles' | 'horario'
  >;
  casos: { nombre: string; ahoraUtc: string; instanteUtc: string; valido: boolean }[];
}

// LA MISMA tabla que lee el backend (backend/src/servicios/domain/reglas-solicitud.spec.ts): si divergen,
// una de las dos suites falla.
const tabla = JSON.parse(
  readFileSync(new URL('../../../../../specs/HU06-solicitud-servicio/casos-hora-recogida.json', import.meta.url), 'utf8'),
) as Tabla;

const reglasEn = (ahoraUtc: string): ReglasSolicitud => ({
  ...tabla.reglasSupuestas,
  ahoraUtc,
  maxActivas: 3,
  direccion: { min: 5, max: 200 },
  indicacionesMax: 500,
});

describe('esFranjaValida con la tabla compartida', () => {
  it('la tabla tiene al menos 20 casos, válidos e inválidos', () => {
    expect(tabla.casos.length).toBeGreaterThanOrEqual(20);
    expect(tabla.casos.some((c) => c.valido)).toBe(true);
    expect(tabla.casos.some((c) => !c.valido)).toBe(true);
  });

  it.each(tabla.casos.map((c) => [c.nombre, c] as const))('%s', (_nombre, caso) => {
    expect(esFranjaValida(caso.instanteUtc, caso.ahoraUtc, tabla.reglasSupuestas)).toBe(caso.valido);
  });

  it('acepta instantes como texto o como Date, y rechaza los inválidos', () => {
    const ahora = '2026-10-06T19:10:00.000Z';
    const reglas = tabla.reglasSupuestas;
    expect(esFranjaValida(new Date('2026-10-07T12:00:00.000Z'), new Date(ahora), reglas)).toBe(true);
    expect(esFranjaValida('no es una fecha', ahora, reglas)).toBe(false);
    expect(esFranjaValida('2026-10-07T12:00:00.000Z', 'no es una fecha', reglas)).toBe(false);
  });
});

describe('aHoraColombia', () => {
  it('resta 5 horas y cambia de día cuando corresponde', () => {
    const ms = Date.parse('2026-10-07T03:00:00.000Z'); // en UTC ya es miércoles
    expect(aHoraColombia(ms, -300)).toMatchObject({ anio: 2026, mes: 9, dia: 6, hora: 22, minuto: 0, diaSemana: 2 });
  });
});

describe('diasConFranjas', () => {
  const reglas = reglasEn('2026-10-06T19:10:00.000Z'); // martes 14:10 en Colombia
  const dias = diasConFranjas(reglas);

  it('hoy empieza a las 16:30 (plazo de 2 h) y termina a las 17:00', () => {
    expect(dias[0]).toMatchObject({ clave: '2026-10-06', diaSemana: 2, dia: 6, mes: 9 });
    expect(dias[0].franjas).toEqual(['2026-10-06T21:30:00.000Z', '2026-10-06T22:00:00.000Z']);
  });

  it('el día siguiente tiene todas las franjas de 7:00 a 17:00 cada 30 minutos (21)', () => {
    expect(dias[1].clave).toBe('2026-10-07');
    expect(dias[1].franjas).toHaveLength(21);
    expect(dias[1].franjas[0]).toBe('2026-10-07T12:00:00.000Z');
    expect(dias[1].franjas[20]).toBe('2026-10-07T22:00:00.000Z');
  });

  it('no aparecen domingos', () => {
    expect(dias.some((d) => d.diaSemana === 0)).toBe(false);
    expect(dias.some((d) => d.clave === '2026-10-11')).toBe(false);
  });

  it('llega hasta el horizonte (14 días): el último día termina a las 14:00 (la hora de ahora)', () => {
    const ultimo = dias[dias.length - 1];
    expect(ultimo.clave).toBe('2026-10-20');
    expect(ultimo.franjas[ultimo.franjas.length - 1]).toBe('2026-10-20T19:00:00.000Z');
    // 15 días corridos (6 al 20 de octubre) menos los 2 domingos (11 y 18)
    expect(dias).toHaveLength(13);
  });

  it('todas las franjas son válidas según esFranjaValida, con «Z» y milisegundos en cero', () => {
    for (const dia of dias) {
      for (const franja of dia.franjas) {
        expect(franja.endsWith('Z')).toBe(true);
        expect(franja.endsWith(':00.000Z')).toBe(true);
        expect(esFranjaValida(franja, reglas.ahoraUtc, reglas)).toBe(true);
      }
    }
  });

  it('y no se deja fuera ninguna franja válida (se compara con la tabla de la regla)', () => {
    // Cada franja de media hora entre ahora y el horizonte que esFranjaValida acepta debe estar listada.
    const listadas = new Set(dias.flatMap((d) => d.franjas));
    const desde = Date.parse(reglas.ahoraUtc);
    let esperadas = 0;
    for (let t = desde; t <= desde + 15 * 24 * 60 * 60_000; t += 30 * 60_000) {
      const iso = new Date(Math.ceil(t / (30 * 60_000)) * 30 * 60_000).toISOString();
      if (esFranjaValida(iso, reglas.ahoraUtc, reglas)) {
        esperadas += 1;
        expect(listadas.has(iso), iso).toBe(true);
      }
    }
    expect(esperadas).toBe(listadas.size);
  });

  it('si ya es tarde hoy, hoy no aparece y se empieza por el día siguiente', () => {
    const tarde = diasConFranjas(reglasEn('2026-10-07T03:00:00.000Z')); // martes 22:00 en Colombia
    expect(tarde[0].clave).toBe('2026-10-07');
    expect(tarde[0].franjas[0]).toBe('2026-10-07T12:00:00.000Z');
  });

  it('un domingo se empieza por el lunes', () => {
    const domingo = diasConFranjas(reglasEn('2026-10-11T15:00:00.000Z')); // domingo 10:00 en Colombia
    expect(domingo[0].clave).toBe('2026-10-12');
    expect(domingo[0].diaSemana).toBe(1);
  });

  it('con una hora del servidor inválida no ofrece ninguna franja', () => {
    expect(diasConFranjas(reglasEn('no es una fecha'))).toEqual([]);
  });

  it('no depende de la zona horaria del celular', () => {
    const original = process.env.TZ;
    try {
      for (const tz of ['UTC', 'Asia/Tokyo', 'America/Los_Angeles']) {
        process.env.TZ = tz;
        const d = diasConFranjas(reglasEn('2026-10-06T19:10:00.000Z'));
        expect(d[0].franjas[0], tz).toBe('2026-10-06T21:30:00.000Z');
        expect(d).toHaveLength(13);
      }
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });
});

describe('formato en hora de Colombia', () => {
  it.each([
    ['2026-10-06T21:30:00.000Z', 'mar 6 oct · 4:30 p. m.'],
    ['2026-10-07T12:00:00.000Z', 'mié 7 oct · 7:00 a. m.'],
    ['2026-10-12T05:00:00.000Z', 'lun 12 oct · 12:00 a. m.'],
    ['2026-10-07T17:00:00.000Z', 'mié 7 oct · 12:00 p. m.'],
    ['2026-10-07T03:00:00.000Z', 'mar 6 oct · 10:00 p. m.'],
  ])('%s → %s', (iso, esperado) => {
    expect(formatearFechaHora(iso, -300)).toBe(esperado);
  });

  it('la hora sola', () => {
    expect(formatearHora('2026-10-07T22:30:00.000Z', -300)).toBe('5:30 p. m.');
    expect(formatearHora('2026-10-07T12:30:00.000Z', -300)).toBe('7:30 a. m.');
  });

  it('un instante inválido no muestra «NaN» ni «undefined»', () => {
    for (const texto of [formatearFechaHora('no es una fecha', -300), formatearHora('', -300)]) {
      expect(texto).toBe('');
      expect(texto).not.toMatch(/NaN|undefined/);
    }
  });
});
