import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ErrorReporteApp, MENSAJE_GENERICO, MENSAJES_POR_CODIGO, mensajeParaCodigo } from './errores';

// HU15 · T33 · RH15-65. Cada `code` que puede devolver el backend del reporte tiene su mensaje en español. La prueba de contrato LEE los códigos del
// backend: si allá se agrega uno y aquí no, esta prueba falla.
const TEXTO_PROHIBIDO = /undefined|null|NaN|\[object|error \d{3}/i;

describe('MENSAJES_POR_CODIGO cubre todos los códigos del backend (contrato de fuente)', () => {
  const fuente = readFileSync(join(__dirname, '../../../../../backend/src/reportes-inicial/application/errores-reporte.ts'), 'utf8');
  const bloque = /export const ERRORES_REPORTE = \{([\s\S]*?)\} as const;/.exec(fuente)?.[1] ?? '';
  const codigosBackend = [...bloque.matchAll(/^\s{2}([A-Z_]+):\s*\{\s*estado:/gm)].map((m) => m[1]);
  const PROPIOS_DE_LA_APP = ['SIN_CONEXION', 'TIEMPO_AGOTADO', 'RESPUESTA_INVALIDA'];

  it('encuentra los códigos del backend (la prueba no pasa en vacío)', () => {
    expect(codigosBackend.length).toBeGreaterThanOrEqual(13);
    expect(codigosBackend).toContain('HALLAZGOS_SIN_REVISAR');
  });

  it.each(codigosBackend.map((c) => [c]))('el código %s tiene mensaje', (codigo) => {
    expect(MENSAJES_POR_CODIGO[codigo as string], codigo).toBeTruthy();
  });

  it('la app no inventa códigos que el backend no devuelve (salvo los propios)', () => {
    expect(Object.keys(MENSAJES_POR_CODIGO).filter((c) => !codigosBackend.includes(c) && !PROPIOS_DE_LA_APP.includes(c))).toEqual([]);
  });
});

describe('mensajes', () => {
  it('están en español, con texto útil y sin valores técnicos', () => {
    for (const [codigo, mensaje] of Object.entries(MENSAJES_POR_CODIGO)) {
      expect(mensaje.length, codigo).toBeGreaterThan(10);
      expect(mensaje, codigo).not.toMatch(TEXTO_PROHIBIDO);
    }
  });

  it('un código desconocido o ausente cae en un mensaje genérico, nunca en texto técnico', () => {
    for (const c of ['NO_EXISTE', '', undefined, null, 42, '__proto__', 'toString', 'constructor']) {
      expect(mensajeParaCodigo(c as never)).toBe(MENSAJE_GENERICO);
    }
  });

  it('HALLAZGOS_SIN_REVISAR dice cuántos faltan, en singular y plural', () => {
    expect(mensajeParaCodigo('HALLAZGOS_SIN_REVISAR', { pendientes: 1 })).toBe('Revisa el hallazgo pendiente antes de enviar.');
    expect(mensajeParaCodigo('HALLAZGOS_SIN_REVISAR', { pendientes: 3 })).toBe('Revisa los 3 hallazgos pendientes antes de enviar.');
    expect(mensajeParaCodigo('HALLAZGOS_SIN_REVISAR')).toBe('Revisa los hallazgos pendientes antes de enviar.');
    for (const raro of [0, -1, 1.5, Number.NaN, '3', null]) {
      expect(mensajeParaCodigo('HALLAZGOS_SIN_REVISAR', { pendientes: raro as never })).toBe('Revisa los hallazgos pendientes antes de enviar.');
    }
  });

  it('las operaciones de discrepancia y de fotos explican qué hacer', () => {
    expect(mensajeParaCodigo('DISCREPANCIA_SIN_DETALLE')).toMatch(/indica qué no coincide|escribe un comentario/i);
    expect(mensajeParaCodigo('INSPECCION_SIN_CERRAR')).toMatch(/cierra la inspección/i);
    expect(mensajeParaCodigo('SIN_CONEXION')).toMatch(/conexión/i);
  });
});

describe('ErrorReporteApp', () => {
  it('lleva mensaje, code, status, si hubo respuesta, la espera y los pendientes', () => {
    const e = new ErrorReporteApp('Mensaje', 'HALLAZGOS_SIN_REVISAR', 409, true, 4, 2);
    expect(e).toBeInstanceOf(Error);
    expect(e).toMatchObject({ message: 'Mensaje', code: 'HALLAZGOS_SIN_REVISAR', status: 409, hayRespuesta: true, esperaSegundos: 4, pendientes: 2, name: 'ErrorReporteApp' });
  });
});
