import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// HU16 · FASE 1 (rojo): contrato de la migración SQL (se valida el texto; la ejecución real exige una base de pruebas).
const RAIZ = '../../../../';
const SQL = readFileSync(
  new URL(`${RAIZ}supabase/migrations/20261019000000_hu16_evidencias_lavado_storage.sql`, import.meta.url),
  'utf8',
).replace(/\r/g, '');
const DOC = new URL(`${RAIZ}docs/migraciones/HU16-preflight-y-reversa.md`, import.meta.url);

describe('migración 20261019000000_hu16_evidencias_lavado_storage.sql', () => {
  it('revoca UPDATE y DELETE sobre evidencias_lavado al rol authenticated (inmutabilidad absoluta)', () => {
    expect(SQL).toMatch(/revoke\s+update\s*,\s*delete\s+on\s+table\s+public\.evidencias_lavado\s+from\s+authenticated\s*;/i);
  });

  it('la política INSERT exige que archivo_url empiece por servicios/<servicio_id>/', () => {
    expect(SQL).toMatch(
      /starts_with\(\s*archivo_url\s*,\s*'servicios\/'\s*\|\|\s*servicio_id::text\s*\|\|\s*'\/'\s*\)/i,
    );
  });

  it('la política INSERT rechaza URLs externas y secuencias de navegación', () => {
    expect(SQL).toMatch(/archivo_url\s*!~\s*'/i);
  });

  it('usa es_admin() y mi_cliente_id(), no la tabla inexistente public.usuarios', () => {
    expect(SQL).toContain('(select public.es_admin())');
    expect(SQL).toContain('(select public.mi_cliente_id())');
    expect(SQL).not.toMatch(/public\.usuarios/i);
    expect(SQL).not.toMatch(/cliente_id\s*=\s*auth\.uid\(\)/i);
  });

  it('no contiene políticas permisivas using(true) / with check(true), ni siquiera en el rollback', () => {
    expect(SQL).not.toMatch(/(using|with\s+check)\s*\(\s*true\s*\)/i);
  });

  it('no mantiene la cláusula muerta del service_role (ignora RLS)', () => {
    expect(SQL).not.toMatch(/auth\.jwt\(\)\s*->>\s*'role'\s*=\s*'service_role'/i);
  });

  it('documenta la reversa con DROP de las políticas nuevas y exige el documento de pre-vuelo', () => {
    expect(SQL).toMatch(/drop policy if exists "?conductor_sube_evidencias_lavado"? on storage\.objects/i);
    expect(SQL).toContain('docs/migraciones/HU16-preflight-y-reversa.md');
  });

  it('existe el documento que obliga a capturar las políticas previas reales antes de migrar', () => {
    expect(existsSync(DOC)).toBe(true);
    const texto = readFileSync(DOC, 'utf8');
    expect(texto).toContain('pg_policies');
    expect(texto).toMatch(/antes de (ejecutar|migrar)/i);
  });
});
