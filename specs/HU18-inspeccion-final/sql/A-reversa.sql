-- HU18 · A · REVERSA   (NO EJECUTADA — la ejecuta Sofía)
-- Deshace supabase/migrations/20261021000000_hu18_a_excepciones.sql. Solo objetos hu18_*: no toca nada de HU13, HU15 ni HU33.
-- Se NIEGA a ejecutarse si hay filas en inspeccion_excepciones (son evidencia: nunca se borran) o si las funciones de la migración B
-- (hu18_registrar_excepcion, hu18_retirar_excepcion, hu18_cerrar_inspeccion_final, hu18_comparativo_final) siguen existiendo: primero B-reversa.sql.
begin;

do $$
begin
  if to_regclass('public.inspeccion_excepciones') is not null then
    if exists (select 1 from public.inspeccion_excepciones) then
      raise exception 'Hay excepciones registradas: son evidencia y no se borran. No se revierte nada';
    end if;
  end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
              and p.proname in ('hu18_registrar_excepcion', 'hu18_retirar_excepcion', 'hu18_cerrar_inspeccion_final', 'hu18_comparativo_final')) then
    raise exception 'Primero ejecuta B-reversa.sql (las funciones de la migración B dependen de la tabla)';
  end if;
end $$;

drop trigger if exists hu18_inspeccion_final_upd on public.inspecciones;
drop function if exists public.hu18_inspeccion_final_antes_update();

drop table if exists public.inspeccion_excepciones;      -- arrastra sus triggers, políticas e índices
drop function if exists public.hu18_excepcion_antes_insert();
drop function if exists public.hu18_excepcion_antes_update();
drop function if exists public.hu18_excepcion_antes_delete();
drop function if exists public.hu18_bloquear_truncate();

notify pgrst, 'reload schema';

commit;
