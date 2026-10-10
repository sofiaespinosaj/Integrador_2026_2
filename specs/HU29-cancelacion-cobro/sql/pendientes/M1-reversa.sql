-- HU29 · Reversa de la migración 1. Si la migración 2 ya se ejecutó, ejecuta ANTES M2-reversa.sql.
-- Cuidado: quitar la columna borra los montos cobrados que ya se hubieran guardado. Por eso se detiene si hay alguno.
begin;
do $$
begin
  if to_regprocedure('public.cancelar_servicio_cliente(uuid, uuid, boolean, boolean, numeric)') is not null then
    raise exception 'Ejecuta primero M2-reversa.sql (las funciones nuevas dependen de estos objetos)';
  end if;
  if exists (select 1 from public.servicios where monto_cobro_desplazamiento is not null) then
    raise exception 'Hay servicios con monto cobrado registrado: no se borra la columna. Decide antes qué hacer con esos datos';
  end if;
end $$;
drop trigger if exists servicios_proteger_monto on public.servicios;
drop function if exists public.proteger_monto_cobro();
alter table public.servicios drop constraint if exists servicios_monto_cobro_con_cobro;
alter table public.servicios drop constraint if exists servicios_monto_cobro_positivo;
alter table public.servicios drop column if exists monto_cobro_desplazamiento;
drop table if exists public.parametros_cancelacion;
notify pgrst, 'reload schema';
commit;
