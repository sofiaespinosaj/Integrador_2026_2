-- HU15 · A · REVERSA   (NO EJECUTADA — solo si hay que deshacer la migración A)
-- Borra las tablas del reporte y TODO lo que contienen (reportes, hallazgos). Ejecútala solo si además se revierten la B, la C y la D
-- (la C y la D dependen de estas tablas), o si no hay ningún reporte que conservar. Los triggers se eliminan junto con las tablas.
begin;

do $$
declare
  v_n bigint;
begin
  if to_regclass('public.reportes_estado_inicial') is not null then
    execute 'select count(*) from public.reportes_estado_inicial' into v_n;
    if v_n > 0 then
      raise exception 'Hay % reportes: no se borran automáticamente. Revisa antes de ejecutar la reversa.', v_n;
    end if;
  end if;
end $$;

drop table if exists public.reporte_hallazgos;
drop table if exists public.reportes_estado_inicial;

commit;
