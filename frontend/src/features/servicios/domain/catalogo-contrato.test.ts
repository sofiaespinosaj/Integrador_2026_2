import { describe, expect, it } from 'vitest';
import { formatearCop, PRECIO_NO_DISPONIBLE } from './precio';
import { tipoSeleccionable } from './seleccion';
import type { TipoLavado } from './tipos';

// Respuesta real de GET /servicios/catalogo (capturada el 2026-10-04 del backend de esta rama).
const RESPUESTA_REAL: unknown = JSON.parse(`[
  {"id":"29ecfd52-242c-4488-8ce8-a64c84b47b57","nombre":"Lavado Básico","descripcion":"Limpieza exterior con champú y aspirado interior rápido.","precioBase":30000},
  {"id":"622b0ea0-ee12-421c-8f54-bb1ee48dc6ca","nombre":"Estándar","descripcion":"Lavado exterior e interior básico. [Descripción provisional de prueba]","precioBase":45000},
  {"id":"f9a3ef53-1e0c-46a1-b654-6a4a7086b503","nombre":"Lavado Premium","descripcion":"Lavado completo, encerado, limpieza de tapicería y desinfección.","precioBase":60000},
  {"id":"a659c489-669c-4730-bd7b-12670a7eb4d0","nombre":"10/10","descripcion":null,"precioBase":90000}
]`);

// Respuesta de un backend desactualizado (compilación vieja): clave en snake_case y columnas internas.
const RESPUESTA_BACKEND_VIEJO: unknown = JSON.parse(`[
  {"id":"622b0ea0-ee12-421c-8f54-bb1ee48dc6ca","nombre":"Estándar","descripcion":null,"precio_base":45000,"created_at":"2026-10-04T19:37:16.526356+00:00","activo":true}
]`);

describe('contrato del catálogo que lee la app', () => {
  it('con la respuesta real, cada tipo se puede elegir y muestra su precio en COP', () => {
    const tipos = RESPUESTA_REAL as TipoLavado[];
    expect(tipos.every(tipoSeleccionable)).toBe(true);
    expect(tipos.map((t) => formatearCop(t.precioBase))).toEqual(['$ 30.000', '$ 45.000', '$ 60.000', '$ 90.000']);
  });

  it('la respuesta real trae precioBase numérico (la clave que lee la app)', () => {
    for (const tipo of RESPUESTA_REAL as Record<string, unknown>[]) {
      expect(Object.keys(tipo).sort()).toEqual(['descripcion', 'id', 'nombre', 'precioBase']);
      expect(typeof tipo.precioBase).toBe('number');
    }
  });

  it('con un backend viejo (precio_base) la app no inventa un precio: «Precio no disponible» y no se elige', () => {
    const [tipo] = RESPUESTA_BACKEND_VIEJO as TipoLavado[];
    expect(tipo.precioBase).toBeUndefined();
    expect(formatearCop(tipo.precioBase)).toBe(PRECIO_NO_DISPONIBLE);
    expect(formatearCop(tipo.precioBase)).not.toContain('NaN');
    expect(tipoSeleccionable(tipo)).toBe(false);
  });
});
