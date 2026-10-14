import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MENSAJES_POR_CODIGO, mensajeParaCodigo } from './errores';

// HU13 · T41 · RF-46, RF-47. Cada `code` que puede devolver el backend tiene su mensaje en español para el conductor. La prueba
// de contrato LEE los códigos del backend: si se agrega uno allá y no aquí, esta prueba falla.
const TEXTO_PROHIBIDO = /undefined|null|NaN|\[object|error \d{3}/i;

describe('MENSAJES_POR_CODIGO cubre todos los códigos del backend (contrato de fuente)', () => {
  const fuente = readFileSync(join(__dirname, '../../../../../backend/src/inspecciones/application/errores-inspeccion.ts'), 'utf8');
  const bloque = /export const ERRORES_INSPECCION = \{([\s\S]*?)\} as const;/.exec(fuente)?.[1] ?? '';
  const codigosBackend = [...bloque.matchAll(/^\s{2}([A-Z_]+):\s*\{\s*estado:/gm)].map((m) => m[1]);

  it('encuentra los códigos del backend (la prueba no pasa en vacío)', () => {
    expect(codigosBackend.length).toBeGreaterThanOrEqual(20);
    expect(codigosBackend).toContain('FOTO_YA_CONFIRMADA');
  });

  it.each(codigosBackend.map((c) => [c]))('el código %s tiene mensaje', (codigo) => {
    expect(MENSAJES_POR_CODIGO[codigo], codigo).toBeTruthy();
  });

  it('la app no inventa códigos que el backend no devuelve', () => {
    expect(Object.keys(MENSAJES_POR_CODIGO).filter((c) => !codigosBackend.includes(c) && c !== 'SIN_CONEXION' && c !== 'TIEMPO_AGOTADO')).toEqual([]);
  });
});

describe('mensajes', () => {
  it('están en español, con texto útil y sin valores técnicos', () => {
    for (const [codigo, mensaje] of Object.entries(MENSAJES_POR_CODIGO)) {
      expect(mensaje.length, codigo).toBeGreaterThan(10);
      expect(mensaje, codigo).not.toMatch(TEXTO_PROHIBIDO);
    }
  });

  it('FOTO_YA_CONFIRMADA explica qué hacer: tomar otra', () => {
    expect(mensajeParaCodigo('FOTO_YA_CONFIRMADA')).toMatch(/toma otra|otra foto/i);
  });

  it('las fallas duras le dicen al conductor que repita la foto', () => {
    for (const c of ['FOTO_ILEGIBLE', 'FOTO_MUY_PEQUENA', 'FOTO_GIRADA', 'FOTO_MUY_GRANDE']) {
      expect(mensajeParaCodigo(c), c).toMatch(/vuelve a tomarla|toma otra|otra foto/i);
    }
  });

  it('un código desconocido o ausente cae en un mensaje genérico, nunca en texto técnico', () => {
    for (const c of ['NO_EXISTE', '', undefined, null, 42]) {
      const m = mensajeParaCodigo(c as never);
      expect(m).toBe('No pudimos completar la operación. Intenta de nuevo.');
    }
  });

  it('sin conexión y tiempo agotado tienen su propio mensaje', () => {
    expect(mensajeParaCodigo('SIN_CONEXION')).toMatch(/conexión/i);
    expect(mensajeParaCodigo('TIEMPO_AGOTADO')).toMatch(/tardó|tiempo/i);
  });

  it('no usa Object.prototype: «toString» y «constructor» no son códigos', () => {
    expect(mensajeParaCodigo('toString')).toBe('No pudimos completar la operación. Intenta de nuevo.');
    expect(mensajeParaCodigo('constructor')).toBe('No pudimos completar la operación. Intenta de nuevo.');
  });
});
