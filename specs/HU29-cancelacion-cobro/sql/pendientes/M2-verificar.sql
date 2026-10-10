-- HU29 · M2 · VERIFICACIÓN (solo lectura): existencia, atributos, permisos y huella de las funciones. Un único JSON.
-- El comportamiento (bordes, 409, historial) lo prueba M2-prueba-bordes.sql. Esperado: todo_ok = true.
with f as (
  select p.proname, p.prosecdef, p.provolatile, p.proconfig, pg_get_userbyid(p.proowner) as dueno, p.oid
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('cancelacion_evaluar', 'cotizar_cancelacion_servicio', 'cancelar_servicio_cliente')
), checks as (select jsonb_build_object(
  'tres_funciones',             (select count(*) from f) = 3,
  'cotizar_security_definer',   (select prosecdef from f where proname = 'cotizar_cancelacion_servicio'),
  'cancelar_security_definer',  (select prosecdef from f where proname = 'cancelar_servicio_cliente'),
  'cotizar_es_stable',          (select provolatile = 's' from f where proname = 'cotizar_cancelacion_servicio'),
  'evaluar_es_stable',          (select provolatile = 's' from f where proname = 'cancelacion_evaluar'),
  'search_path_fijo',           (select bool_and(proconfig @> array['search_path=public, pg_temp']) from f),
  'dueno_postgres',             (select bool_and(dueno = 'postgres') from f),
  'cotizar_solo_service_role',  has_function_privilege('service_role', 'public.cotizar_cancelacion_servicio(uuid, uuid)', 'EXECUTE')
        and not has_function_privilege('authenticated', 'public.cotizar_cancelacion_servicio(uuid, uuid)', 'EXECUTE')
        and not has_function_privilege('anon', 'public.cotizar_cancelacion_servicio(uuid, uuid)', 'EXECUTE')
        and not has_function_privilege('public', 'public.cotizar_cancelacion_servicio(uuid, uuid)', 'EXECUTE'),
  'cancelar_solo_service_role', has_function_privilege('service_role', 'public.cancelar_servicio_cliente(uuid, uuid, boolean, boolean, numeric)', 'EXECUTE')
        and not has_function_privilege('authenticated', 'public.cancelar_servicio_cliente(uuid, uuid, boolean, boolean, numeric)', 'EXECUTE')
        and not has_function_privilege('anon', 'public.cancelar_servicio_cliente(uuid, uuid, boolean, boolean, numeric)', 'EXECUTE')
        and not has_function_privilege('public', 'public.cancelar_servicio_cliente(uuid, uuid, boolean, boolean, numeric)', 'EXECUTE'),
  'evaluar_sin_execute_para_nadie', not has_function_privilege('service_role', 'public.cancelacion_evaluar(estado_servicio, uuid, timestamptz, timestamptz)', 'EXECUTE')
        and not has_function_privilege('authenticated', 'public.cancelacion_evaluar(estado_servicio, uuid, timestamptz, timestamptz)', 'EXECUTE')
        and not has_function_privilege('anon', 'public.cancelacion_evaluar(estado_servicio, uuid, timestamptz, timestamptz)', 'EXECUTE'),
  'registrar_cambio_estado_intacta', (select md5(replace(p.prosrc, E'\r', '')) = 'ed8f36533213c11908874af4a9f42170'
        from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'registrar_cambio_estado'),
  'proteger_campos_servicio_intacta', (select md5(replace(p.prosrc, E'\r', '')) = '2caa074a6ec7817238cc5c8691b6939e'
        from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'proteger_campos_servicio'),
  'cambiar_estado_servicio_intacta', (select md5(replace(p.prosrc, E'\r', '')) = '61bc7d8169dbe53d675c8dc7a5ae5de6'
        from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio')
) as c)
select jsonb_build_object(
  'todo_ok', not exists (select 1 from jsonb_each((select c from checks)) e where e.value is distinct from 'true'::jsonb),
  'checks',  (select c from checks),
  'md5_cuerpos_sin_cr', (select jsonb_object_agg(p.proname, md5(replace(p.prosrc, E'\r', '')))
                           from pg_proc p where p.pronamespace = 'public'::regnamespace
                            and p.proname in ('cancelacion_evaluar', 'cotizar_cancelacion_servicio', 'cancelar_servicio_cliente'))
) as m2_verificacion;
