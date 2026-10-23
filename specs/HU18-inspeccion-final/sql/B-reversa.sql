-- HU18 · B · REVERSA   (NO EJECUTADA — la ejecuta Sofía)
-- Deshace supabase/migrations/20261021000100_hu18_b_funciones.sql: borra solo las 4 funciones hu18_* de la migración B.
-- No toca nada de HU13, HU15 ni HU33, ni la tabla de excepciones (eso es A-reversa.sql, que va DESPUÉS).
begin;

drop function if exists public.hu18_registrar_excepcion(uuid, text, text, uuid, text[], text[], integer);
drop function if exists public.hu18_retirar_excepcion(uuid, uuid, uuid);
drop function if exists public.hu18_cerrar_inspeccion_final(uuid, uuid, text[], text[], integer, integer);
drop function if exists public.hu18_comparativo_final(uuid, text[]);

notify pgrst, 'reload schema';

commit;
