import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ANGULOS_OBLIGATORIOS } from './plantilla-angulos.js';
import { esMotivoExcepcion, EXCEPCIONES_PROVISIONALES, LIMITES_EXCEPCIONES, MOTIVOS_EXCEPCION } from './excepciones.js';

// HU18 · T12 · RH18-42, RH18-47, CA-8, CA-39. Los motivos de excepción (lista cerrada, sin texto libre) y el tope PROVISIONAL de
// excepciones activas, en un solo lugar. Los códigos deben ser EXACTAMENTE los del CHECK de la migración A.
const CODIGOS = ['espacio_insuficiente', 'acceso_bloqueado', 'condiciones_inseguras', 'iluminacion_insuficiente', 'falla_del_dispositivo'];

describe('MOTIVOS_EXCEPCION', () => {
  it('son exactamente los 5 motivos aprobados, en ese orden, cada uno con su texto para el conductor', () => {
    expect(MOTIVOS_EXCEPCION.map((m) => m.codigo)).toEqual(CODIGOS);
    for (const m of MOTIVOS_EXCEPCION) {
      expect(m.texto.length).toBeGreaterThan(10);
      expect(m.texto).not.toMatch(/undefined|null|NaN/);
    }
  });

  it('no existe el motivo retirado ni uno genérico «otro»', () => {
    const codigos = MOTIVOS_EXCEPCION.map((m) => m.codigo as string);
    expect(codigos).not.toContain('elemento_inexistente');
    expect(codigos).not.toContain('otro');
  });

  it('esMotivoExcepcion acepta solo los códigos de la lista (nada de texto libre)', () => {
    for (const c of CODIGOS) expect(esMotivoExcepcion(c)).toBe(true);
    for (const malo of ['otro', 'elemento_inexistente', '', ' acceso_bloqueado', 'ACCESO_BLOQUEADO', null, undefined, 7, {}, ['acceso_bloqueado']]) {
      expect(esMotivoExcepcion(malo)).toBe(false);
    }
    expect(esMotivoExcepcion('__proto__')).toBe(false);
    expect(esMotivoExcepcion('toString')).toBe(false);
  });

  it('la lista es de solo lectura', () => {
    expect(Object.isFrozen(MOTIVOS_EXCEPCION)).toBe(true);
  });
});

describe('LIMITES_EXCEPCIONES (D15)', () => {
  it('el tope inicial es 3 y está marcado como PROVISIONAL', () => {
    expect(LIMITES_EXCEPCIONES.maxActivas).toBe(3);
    expect(EXCEPCIONES_PROVISIONALES).toBe(true);
    expect(Object.isFrozen(LIMITES_EXCEPCIONES)).toBe(true);
  });

  it('el tope es MENOR que el número de obligatorias: una final nunca cierra sin fotos (las funciones de la base lo exigen)', () => {
    expect(LIMITES_EXCEPCIONES.maxActivas).toBeGreaterThanOrEqual(1);
    expect(LIMITES_EXCEPCIONES.maxActivas).toBeLessThan(ANGULOS_OBLIGATORIOS.length);
  });
});

describe('coherencia con la migración A y fuente única', () => {
  const migracion = readFileSync(resolve(__dirname, '../../../../supabase/migrations/20261021000000_hu18_a_excepciones.sql'), 'utf8');

  it('el CHECK de la migración A lista exactamente los mismos motivos', () => {
    const check = /inspeccion_excepciones_motivo_check\s+check \(motivo in \(([^)]*)\)\)/.exec(migracion);
    expect(check).not.toBeNull();
    const enLaBase = [...(check?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(enLaBase).toEqual(CODIGOS);
  });

  it('la función de registro de la migración B acepta los mismos motivos', () => {
    const b = readFileSync(resolve(__dirname, '../../../../supabase/migrations/20261021000100_hu18_b_funciones.sql'), 'utf8');
    for (const c of CODIGOS) expect(b).toContain(`'${c}'`);
  });

  it('el tope y los motivos no se escriben en ningún otro archivo de producción del módulo', () => {
    const raiz = resolve(__dirname, '..');
    const archivos = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const r = join(dir, n);
        return statSync(r).isDirectory() ? archivos(r) : [r];
      });
    const produccion = archivos(raiz)
      .filter((r) => r.endsWith('.ts') && !r.endsWith('.spec.ts') && !r.replaceAll('\\', '/').includes('/testing/'))
      .filter((r) => !r.replaceAll('\\', '/').endsWith('/domain/excepciones.ts'));
    const sinComentarios = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const ruta of produccion) {
      const codigo = sinComentarios(readFileSync(ruta, 'utf8'));
      for (const c of CODIGOS) expect(codigo.includes(`'${c}'`), `${ruta} escribe el motivo ${c}`).toBe(false);
      expect(/maxActivas\s*[:=]\s*\d/.test(codigo), `${ruta} escribe el tope`).toBe(false);
    }
  });
});
