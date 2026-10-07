import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  ESTADOS_SERVICIO,
  HITOS,
  MATRIZ,
  MOTIVO_MAX,
  MOTIVO_MIN,
  NOMBRES_ESTADO,
  buscarTransicion,
  esAsignacion,
  esEstadoServicio,
  formaCanonicaMatriz,
  generarMatriz,
  normalizarMotivo,
  validarMotivo,
} from './matriz-transiciones.js';

// La cuadrícula de requirements.md §2, escrita a mano aquí a propósito: es el ORÁCULO de la prueba.
// A = admin sin motivo · M = admin con motivo · C = conductor asignado · S = sistema · — = prohibido · = = mismo estado.
// Filas: origen; columnas: destino, en el orden del enum.
const ORDEN = [
  'solicitado',
  'conductor_asignado',
  'en_camino_recogida',
  'inspeccion_inicial',
  'en_camino_lavadero',
  'en_lavadero',
  'lavado_en_proceso',
  'lavado_terminado',
  'en_camino_regreso',
  'vehiculo_entregado',
  'servicio_finalizado',
  'cancelado',
];
const CUADRICULA: string[][] = [
  ['=', 'A', '—', '—', '—', '—', '—', '—', '—', '—', '—', 'M'],
  ['—', '=', 'C·M', 'M', 'M', 'M', 'M', 'M', 'M', 'M', '—', 'M'],
  ['—', 'M', '=', 'C·M', 'M', 'M', 'M', 'M', 'M', 'M', '—', 'M'],
  ['—', 'M', 'M', '=', 'C·M', 'M', 'M', 'M', 'M', 'M', '—', '—'],
  ['—', 'M', 'M', 'M', '=', 'C·M', 'M', 'M', 'M', 'M', '—', '—'],
  ['—', 'M', 'M', 'M', 'M', '=', 'C·M', 'M', 'M', 'M', '—', '—'],
  ['—', 'M', 'M', 'M', 'M', 'M', '=', 'C·M', 'M', 'M', '—', '—'],
  ['—', 'M', 'M', 'M', 'M', 'M', 'M', '=', 'C·M', 'M', '—', '—'],
  ['—', 'M', 'M', 'M', 'M', 'M', 'M', 'M', '=', 'C·M', '—', '—'],
  ['—', 'M', 'M', 'M', 'M', 'M', 'M', 'M', 'M', '=', 'A·S', '—'],
  ['—', '—', '—', '—', '—', '—', '—', '—', '—', '—', '=', '—'],
  ['—', '—', '—', '—', '—', '—', '—', '—', '—', '—', '—', '='],
];

// Qué debe devolver buscarTransicion para un rol según la celda. `undefined` = prohibido.
function esperado(celda: string, rol: string): { requiereMotivo: boolean } | undefined {
  const partes = celda.split('·');
  if (rol === 'conductor' && partes.includes('C')) return { requiereMotivo: false };
  if (rol === 'sistema' && partes.includes('S')) return { requiereMotivo: false };
  if (rol === 'admin' && partes.includes('A')) return { requiereMotivo: false };
  if (rol === 'admin' && partes.includes('M')) return { requiereMotivo: true };
  return undefined;
}

const ROLES_PROBADOS = ['cliente', 'conductor', 'admin', 'sistema'];
const CASOS = ORDEN.flatMap((origen, i) =>
  ORDEN.flatMap((destino, j) => ROLES_PROBADOS.map((rol) => ({ origen, destino, rol, celda: CUADRICULA[i][j] }))),
);

describe('matriz de transiciones: cuadrícula 12 × 12 × 4 roles', () => {
  it('la cuadrícula del oráculo tiene 12 filas de 12 columnas', () => {
    expect(CUADRICULA).toHaveLength(12);
    for (const fila of CUADRICULA) expect(fila).toHaveLength(12);
  });

  it('son 576 casos', () => {
    expect(CASOS).toHaveLength(576);
  });

  it.each(CASOS)('$origen → $destino como $rol (celda $celda)', ({ origen, destino, rol, celda }) => {
    const t = buscarTransicion(origen, destino, rol);
    const e = esperado(celda, rol);
    if (e === undefined) {
      expect(t).toBeUndefined();
    } else {
      expect(t).toEqual({ origen, destino, rol, requiereMotivo: e.requiereMotivo });
    }
  });
});

describe('matriz de transiciones: forma y totales', () => {
  it('tiene 86 filas: admin 77, conductor 8, sistema 1', () => {
    expect(MATRIZ).toHaveLength(86);
    const por = (rol: string) => MATRIZ.filter((t) => t.rol === rol).length;
    expect([por('admin'), por('conductor'), por('sistema')]).toEqual([77, 8, 1]);
  });

  it('el orden del oráculo es el del enum y el de los hitos', () => {
    expect([...ESTADOS_SERVICIO]).toEqual(ORDEN);
    expect([...HITOS]).toEqual(ORDEN.slice(0, 10));
    expect(HITOS).toHaveLength(10);
  });

  it('ningún estado terminal tiene salida, ni para el admin', () => {
    expect(MATRIZ.filter((t) => t.origen === 'servicio_finalizado' || t.origen === 'cancelado')).toEqual([]);
  });

  it('nadie llega a «solicitado» y el cliente no figura', () => {
    expect(MATRIZ.filter((t) => t.destino === 'solicitado')).toEqual([]);
    expect(MATRIZ.filter((t) => (t.rol as string) === 'cliente')).toEqual([]);
  });

  it('`sistema` solo puede finalizar desde «vehiculo_entregado»', () => {
    expect(MATRIZ.filter((t) => t.rol === 'sistema')).toEqual([
      { origen: 'vehiculo_entregado', destino: 'servicio_finalizado', rol: 'sistema', requiereMotivo: false },
    ]);
  });

  it('el conductor solo avanza de a un paso, del hito 2 al 10', () => {
    const pasos = MATRIZ.filter((t) => t.rol === 'conductor').map((t) => [t.origen, t.destino]);
    expect(pasos).toEqual(ORDEN.slice(1, 9).map((o, i) => [o, ORDEN[i + 2]]));
  });

  it('cancelar es solo del admin, con motivo y solo desde los tres primeros estados', () => {
    const canc = MATRIZ.filter((t) => t.destino === 'cancelado');
    expect(canc.map((t) => [t.origen, t.rol, t.requiereMotivo])).toEqual([
      ['solicitado', 'admin', true],
      ['conductor_asignado', 'admin', true],
      ['en_camino_recogida', 'admin', true],
    ]);
  });

  it('la matriz es estable: generarMatriz() devuelve lo mismo cada vez y sin duplicados', () => {
    expect(generarMatriz()).toEqual(MATRIZ);
    const claves = MATRIZ.map((t) => `${t.origen}>${t.destino}:${t.rol}`);
    expect(new Set(claves).size).toBe(claves.length);
  });

  it('un estado desconocido nunca tiene transición', () => {
    expect(buscarTransicion('inventado', 'solicitado', 'admin')).toBeUndefined();
    expect(buscarTransicion('solicitado', 'inventado', 'admin')).toBeUndefined();
  });

  it('todos los estados tienen nombre en español', () => {
    for (const estado of ESTADOS_SERVICIO) expect(NOMBRES_ESTADO[estado]).toMatch(/\S/);
  });

  it('esEstadoServicio y esAsignacion', () => {
    expect(ESTADOS_SERVICIO.every(esEstadoServicio)).toBe(true);
    expect(esEstadoServicio('aprobado')).toBe(false);
    expect(esEstadoServicio(undefined)).toBe(false);
    expect(esAsignacion('solicitado', 'conductor_asignado')).toBe(true);
    expect(esAsignacion('conductor_asignado', 'en_camino_recogida')).toBe(false);
  });
});

describe('paridad con la migración 2', () => {
  // M2-verificar.sql vive junto a las migraciones propuestas; solo se mueve a supabase/migrations el archivo de la
  // migración, no su verificación.
  const verificar = readFileSync(
    new URL('../../../../specs/HU09-transicion-estados/sql/pendientes/M2-verificar.sql', import.meta.url),
    'utf8',
  );

  it('el md5 de la forma canónica es el «hash esperado» de M2-verificar.sql (y el que compara la base)', () => {
    const hash = createHash('md5').update(formaCanonicaMatriz()).digest('hex');
    expect(verificar).toContain(`hash esperado de la matriz: ${hash}`);
    expect(verificar).toContain(`= '${hash}'`);
  });

  it('M2-verificar.sql espera las mismas 86 filas', () => {
    expect(verificar).toContain('count(*) = 86');
    expect(verificar).toContain('admin 77, conductor 8, sistema 1');
  });
});

describe('motivo', () => {
  it('normalizarMotivo recorta y devuelve null si queda vacío', () => {
    expect(normalizarMotivo('  hola  ')).toBe('hola');
    expect(normalizarMotivo('   ')).toBeNull();
    expect(normalizarMotivo(undefined)).toBeNull();
    expect(normalizarMotivo(null)).toBeNull();
  });

  it.each([
    ['ausente', undefined, false],
    ['vacío', '', false],
    ['solo espacios', '          ', false],
    [`${MOTIVO_MIN - 1} caracteres`, 'a'.repeat(MOTIVO_MIN - 1), false],
    [`${MOTIVO_MIN} caracteres`, 'a'.repeat(MOTIVO_MIN), true],
    [`${MOTIVO_MIN} caracteres con espacios alrededor`, `   ${'a'.repeat(MOTIVO_MIN)}   `, true],
    [`${MOTIVO_MAX} caracteres`, 'a'.repeat(MOTIVO_MAX), true],
    [`${MOTIVO_MAX + 1} caracteres`, 'a'.repeat(MOTIVO_MAX + 1), false],
  ])('con motivo requerido: %s', (_caso, motivo, valido) => {
    expect(validarMotivo(motivo, true).valido).toBe(valido);
  });

  it('sin motivo requerido es opcional, pero nunca más largo que el máximo', () => {
    expect(validarMotivo(undefined, false)).toEqual({ valido: true, motivo: null });
    expect(validarMotivo('corto', false)).toEqual({ valido: true, motivo: 'corto' });
    expect(validarMotivo('a'.repeat(MOTIVO_MAX + 1), false)).toEqual({ valido: false });
  });
});
