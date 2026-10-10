-- HU29 · M1 · VERIFICACIÓN — un único JSON, sin datos personales. BEGIN … ROLLBACK: nada queda guardado.
-- Si tu editor solo muestra el resultado de la última sentencia, ejecuta desde BEGIN hasta el SELECT sin el ROLLBACK y luego
-- ejecuta ROLLBACK. Esperado: todo_ok = true.
begin;

create temp table t_pruebas (k text primary key, v boolean) on commit drop;

-- true = la sentencia FUE RECHAZADA (lo esperado); false = se ejecutó sin error. Siempre se revierte (error centinela).
create function pg_temp.rechaza(p_sql text) returns boolean language plpgsql as $f$
declare v boolean := false;
begin
  begin
    execute p_sql;
    raise exception 'sentinela' using errcode = 'ZZ999';
  exception
    when sqlstate 'ZZ999' then v := false;
    when others then v := true;
  end;
  return v;
end $f$;

insert into t_pruebas values
  ('segunda_fila_rechazada', pg_temp.rechaza('insert into public.parametros_cancelacion (id, umbral_minutos) values (false, 60)')),
  ('tarifa_cero_rechazada',  pg_temp.rechaza('update public.parametros_cancelacion set tarifa_desplazamiento = 0')),
  ('umbral_cero_rechazado',  pg_temp.rechaza('update public.parametros_cancelacion set umbral_minutos = 0'));

-- monto con cobro_desplazamiento = false rechazado (solo si hay algún servicio con cobro false; si no, no se inventa)
insert into t_pruebas values ('monto_sin_cobro_rechazado',
  case when exists (select 1 from public.servicios where not cobro_desplazamiento)
       then pg_temp.rechaza('update public.servicios set monto_cobro_desplazamiento = 1 where id = (select id from public.servicios where not cobro_desplazamiento limit 1)')
       else true end);

with checks as (select jsonb_build_object(
  'tabla_existe',             to_regclass('public.parametros_cancelacion') is not null,
  'rls_activa',               (select c.relrowsecurity from pg_class c where c.oid = 'public.parametros_cancelacion'::regclass),
  'sin_politicas',            not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'parametros_cancelacion'),
  'una_sola_fila',            (select count(*) from public.parametros_cancelacion) = 1,
  'umbral_positivo',          (select umbral_minutos > 0 from public.parametros_cancelacion),
  'authenticated_sin_select', not has_table_privilege('authenticated', 'public.parametros_cancelacion', 'SELECT'),
  'anon_sin_select',          not has_table_privilege('anon', 'public.parametros_cancelacion', 'SELECT'),
  'service_role_con_select',  has_table_privilege('service_role', 'public.parametros_cancelacion', 'SELECT'),
  'columna_monto_numeric_nulable', exists (select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'servicios' and column_name = 'monto_cobro_desplazamiento'
          and data_type = 'numeric' and is_nullable = 'YES'),
  'cobro_desplazamiento_sigue_boolean', exists (select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'servicios' and column_name = 'cobro_desplazamiento'
          and data_type = 'boolean' and is_nullable = 'NO'),
  'check_monto_positivo',     exists (select 1 from pg_constraint where conrelid = 'public.servicios'::regclass and conname = 'servicios_monto_cobro_positivo'),
  'check_monto_con_cobro',    exists (select 1 from pg_constraint where conrelid = 'public.servicios'::regclass and conname = 'servicios_monto_cobro_con_cobro'),
  'trigger_monto_activo',     exists (select 1 from pg_trigger where tgrelid = 'public.servicios'::regclass and tgname = 'servicios_proteger_monto' and tgenabled = 'O'),
  'funcion_monto_es_invoker', (select not p.prosecdef from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'proteger_monto_cobro'),
  'funcion_monto_search_path_fijo', (select p.proconfig @> array['search_path=public, pg_temp']
        from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'proteger_monto_cobro'),
  'proteger_campos_servicio_intacta', (select md5(replace(p.prosrc, E'\r', '')) = '2caa074a6ec7817238cc5c8691b6939e'
        from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'proteger_campos_servicio'),
  'cancelar_servicio_intacta', (select md5(replace(p.prosrc, E'\r', '')) = '246ceac25c5869890fca9c8a2b2a97ac'
        from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cancelar_servicio')
) || (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from t_pruebas) as c)
select jsonb_build_object(
  'todo_ok', not exists (select 1 from jsonb_each((select c from checks)) e where e.value is distinct from 'true'::jsonb),
  'checks',  (select c from checks),
  'info',    jsonb_build_object(
               'umbral_minutos',      (select umbral_minutos from public.parametros_cancelacion),
               'tarifa_definida',     (select tarifa_desplazamiento is not null from public.parametros_cancelacion),
               'servicios_con_monto', (select count(*) from public.servicios where monto_cobro_desplazamiento is not null))
) as m1_verificacion;

rollback;
