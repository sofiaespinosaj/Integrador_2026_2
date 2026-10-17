-- HU15 · E · REVERSA (lo ejecuta Sofía solo si hay que deshacer la migración E). Borra la tabla de notificaciones con todo lo suyo (políticas,
-- triggers, índices y su lugar en la publicación de Realtime) y las dos funciones de la migración. No toca ninguna otra tabla.
-- OJO: borra las notificaciones guardadas; la app deja de mostrar los avisos del reporte (el reporte en sí sigue funcionando igual).
begin;

do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notificaciones') then
    alter publication supabase_realtime drop table public.notificaciones;
  end if;
end $$;

drop table if exists public.notificaciones;
drop function if exists public.hu15_notificacion_antes_update();
drop function if exists public.hu15_notificacion_bloquear_truncate();

commit;
