-- HU15 · F · REVERSA. Vuelve el CHECK de tipo a los dos valores de la migración E. OJO: falla si ya hay notificaciones 'reporte_aceptado'; en ese caso,
-- decide antes si se borran (delete from public.notificaciones where tipo = 'reporte_aceptado';) o se deja la migración F puesta.
begin;
alter table public.notificaciones drop constraint if exists notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check check (tipo in ('reporte_enviado', 'reporte_no_aceptado'));
commit;
