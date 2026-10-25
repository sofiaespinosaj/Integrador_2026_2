import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ErrorComparativoApp, MENSAJE_GENERICO, MENSAJES_POR_CODIGO, mensajeParaCodigo } from './errores';

// HU19 · T37 — Mensajes en español por `code`. Una prueba de contrato lee los códigos del backend: si allá se agrega uno y aquí no, falla.
describe('mensajeParaCodigo', () => {
  it('un code conocido da su mensaje; uno desconocido o no-texto, el genérico', () => {
    expect(mensajeParaCodigo('QUEDAN_SIN_AUDITAR')).toMatch(/Revisa/);
    for (const raro of ['nada', '__proto__', 'toString', 7, null, undefined]) expect(mensajeParaCodigo(raro)).toBe(MENSAJE_GENERICO);
  });

  it('QUEDAN_SIN_AUDITAR con cuántas faltan', () => {
    expect(mensajeParaCodigo('QUEDAN_SIN_AUDITAR', { faltantes: { propuestas: 1, angulosSinMarca: 2 } })).toMatch(/1 diferencia propuesta.*2 ángulos sin marcar/);
    expect(mensajeParaCodigo('QUEDAN_SIN_AUDITAR', { faltantes: { propuestas: 0, angulosSinMarca: 0 } })).toBe(MENSAJES_POR_CODIGO.QUEDAN_SIN_AUDITAR);
  });

  it('ningún mensaje deja pasar valores técnicos', () => {
    for (const m of Object.values(MENSAJES_POR_CODIGO)) expect(m).not.toMatch(/undefined|null|NaN|H19|ES426|SQL/);
  });

  it('cubre todos los códigos del backend', () => {
    const fuente = readFileSync(new URL('../../../../../backend/src/reportes-comparativo/application/errores-comparativo.ts', import.meta.url), 'utf8');
    const bloque = fuente.slice(fuente.indexOf('ERRORES_COMPARATIVO = {'), fuente.indexOf('} as const'));
    const codigos = [...bloque.matchAll(/^\s{2}([A-Z_]+):/gm)].map((m) => m[1] as string);
    expect(codigos.length).toBeGreaterThan(10);
    for (const c of codigos) expect(Object.hasOwn(MENSAJES_POR_CODIGO, c), c).toBe(true);
  });
});

describe('ErrorComparativoApp', () => {
  it('lleva mensaje, code, status y extras', () => {
    const e = new ErrorComparativoApp('m', 'C', 409, true, undefined, { propuestas: 1, angulosSinMarca: 0 });
    expect(e).toBeInstanceOf(Error);
    expect(e).toMatchObject({ message: 'm', code: 'C', status: 409, hayRespuesta: true, faltantes: { propuestas: 1, angulosSinMarca: 0 } });
  });
});
