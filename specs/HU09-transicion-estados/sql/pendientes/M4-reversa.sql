-- HU09 · M4a y M4b · REVERSA (NO EJECUTADA). Devuelve los permisos del 2026-10-07 (anon con todo; authenticated con DELETE y TRUNCATE
-- sobre servicios). Ejecuta solo lo que hayas aplicado. El historial de authenticated lo restaura M1-reversa.sql.
begin;
-- Reversa de M4b
grant all on table public.servicios to anon;
grant select, insert, update, delete, truncate on table public.historial_estados to anon;
-- Reversa de M4a
grant delete, truncate on table public.servicios to authenticated;
commit;
