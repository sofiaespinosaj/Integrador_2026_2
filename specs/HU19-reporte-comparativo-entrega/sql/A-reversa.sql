-- ============================================================
-- HU19 · REVERSA de la migración A   (NO EJECUTADA — la ejecuta Sofía)
-- Quita TODO lo que creó la A: tablas, triggers y funciones de HU19. Se detiene si hay datos (reportes comparativos) o si ya existen las funciones de la
-- migración B (reviértela antes con B-reversa.sql). No toca nada de HU13, HU15, HU18 ni HU33.
-- ============================================================
begin;

do $$
begin
  if to_regclass('public.reportes_comparativos') is not null and exists (select 1 from public.reportes_comparativos) then
    raise exception 'Hay reportes comparativos guardados: la reversa no borra evidencia. Elimínalos de forma deliberada antes (los triggers lo impiden)';
  end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'hu19\_%'
                and p.proname not in ('hu19_columnas_cambiadas', 'hu19_bloquear_truncate')
                and p.proname not like 'hu19\_%\_antes\_%') then
    raise exception 'Todavía existen funciones de la migración B (o posteriores): reviértelas antes';
  end if;
end $$;

drop table if exists public.comparativo_diferencias;
drop table if exists public.comparativo_angulos;
drop table if exists public.reportes_comparativos;

drop function if exists public.hu19_reporte_antes_insert();
drop function if exists public.hu19_reporte_antes_update();
drop function if exists public.hu19_reporte_antes_delete();
drop function if exists public.hu19_angulo_antes_insert();
drop function if exists public.hu19_angulo_antes_update();
drop function if exists public.hu19_angulo_antes_delete();
drop function if exists public.hu19_diferencia_antes_insert();
drop function if exists public.hu19_diferencia_antes_update();
drop function if exists public.hu19_diferencia_antes_delete();
drop function if exists public.hu19_bloquear_truncate();
drop function if exists public.hu19_columnas_cambiadas(jsonb, jsonb);

notify pgrst, 'reload schema';

commit;
