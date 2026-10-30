import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CODIGOS_ESTADO_PAGO } from './domain/pago.js';

// HU21: reglas de la migración que no deben romperse por descuido. La verificación contra la base real es
// specs/HU21-pagos-megapagos/sql/verificar.sql (BEGIN … ROLLBACK).
const sql = readFileSync(
  join(import.meta.dirname, '..', '..', '..', 'supabase', 'migrations', '20261029000000_hu21_estado_pago_megapagos.sql'),
  'utf8',
);
const sinComentarios = sql.replace(/--.*$/gm, '');

describe('Migración HU21 (código)', () => {
  it('va en una transacción y documenta su reversión', () => {
    expect(sinComentarios.trim().startsWith('begin;')).toBe(true);
    expect(sinComentarios.trim().endsWith('commit;')).toBe(true);
    expect(sql).toContain('REVERSIÓN (DOWN)');
  });

  it('no oculta errores ni crea tablas que pertenecen al esquema base', () => {
    expect(sinComentarios).not.toMatch(/when others then null/i);
    expect(sinComentarios).not.toMatch(/create table if not exists public\.pagos\s*\(/i);
  });

  it('no marca como pagado ningún servicio existente', () => {
    expect(sinComentarios).not.toMatch(/update public\.servicios\s+set estado_pago\s*=\s*'pagado'/i);
  });

  it('los CHECK de estado coinciden con los estados del dominio', () => {
    const lista = CODIGOS_ESTADO_PAGO.map((e) => `'${e}'`).join(', ');
    expect(sinComentarios).toContain(`check (estado_pago in (${lista}))`);
    expect(sinComentarios).toContain(`check (estado in (${lista}))`);
  });

  it('candado: ningún usuario de la app escribe servicios.estado_pago', () => {
    expect(sinComentarios).toMatch(/create trigger servicios_proteger_estado_pago\s+before insert or update on public\.servicios/);
    expect(sinComentarios).toContain('new.estado_pago is distinct from old.estado_pago');
  });

  it('las funciones de pago son SECURITY DEFINER y solo las ejecuta service_role', () => {
    for (const f of ['registrar_intento_pago_hu21', 'sincronizar_intento_pago_hu21']) {
      expect(sinComentarios).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\)\\s+from public, anon, authenticated`));
      expect(sinComentarios).toMatch(new RegExp(`grant execute on function public\\.${f}\\([^)]*\\)\\s+to service_role`));
    }
  });
});
