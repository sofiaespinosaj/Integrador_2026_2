-- ============================================================
-- HU15 · MIGRACIÓN F · notificación «el cliente aceptó el reporte»   (NO EJECUTADA — la ejecuta Sofía)
--
-- Qué hace: amplía el CHECK de public.notificaciones.tipo para admitir 'reporte_aceptado' (aviso al conductor cuando el cliente acepta el reporte).
-- No toca filas, permisos, políticas, triggers ni Realtime.
-- Guardia: se detiene si falta la migración E (tabla notificaciones). Se puede repetir.
-- Verificación: F-verificar.sql · Reversa: F-reversa.sql
-- ============================================================
begin;

do $$
begin
  if to_regclass('public.notificaciones') is null then
    raise exception 'Ejecuta primero la migración E (falta la tabla notificaciones)';
  end if;
end $$;

alter table public.notificaciones drop constraint if exists notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check
  check (tipo in ('reporte_enviado', 'reporte_no_aceptado', 'reporte_aceptado'));

commit;
