-- ================================================================================================
-- HU42: Reversa de solicitudes de devolución y configuración de penalización
-- ================================================================================================

begin;

-- 1. Eliminar tabla y funciones de solicitudes de devolución
drop table if exists public.solicitudes_devolucion cascade;
drop function if exists public.generar_radicado_devolucion() cascade;
drop sequence if exists public.secuencia_radicado_devolucion cascade;

-- 2. Eliminar columna de porcentaje en parametros_cancelacion
do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'parametros_cancelacion'
       and column_name = 'porcentaje_penalizacion_tardia'
  ) then
    alter table public.parametros_cancelacion
      drop column porcentaje_penalizacion_tardia;
  end if;
end $$;

-- 3. Restaurar constraint original de rol en datos_bancarios (HU40)
do $$
begin
  if to_regclass('public.datos_bancarios') is not null then
    -- Limpieza preventiva de filas con rol 'cliente' creadas por HU42 para permitir restaurar el check original
    delete from public.datos_bancarios where rol = 'cliente';

    alter table public.datos_bancarios
      drop constraint if exists datos_bancarios_rol_check;

    alter table public.datos_bancarios
      add constraint datos_bancarios_rol_check
      check (rol in ('conductor', 'lavadero'));
  end if;
end $$;

commit;

