-- HU09 · M2 · VERIFICACIÓN (solo lectura, un JSON). Esperado: "ok": true
--
-- SI "ok" SALE false (aunque sea SOLO por el hash de la matriz): NO SIGAS con el resto del plan (ni backend, ni M3, ni M4)
-- y pásame el JSON completo. No intentes corregir la tabla a mano.
--
-- El hash esperado sale de matriz-transiciones.ts (la prueba de paridad del backend comprueba que esta línea coincide):
--   hash esperado de la matriz: b4ec1fd26c3f510886b1175a90ef7af2   (86 filas: admin 77, conductor 8, sistema 1)
select jsonb_build_object(
  'filas_por_rol',
    (select coalesce(jsonb_object_agg(rol, n), '{}'::jsonb) from (select rol, count(*) n from public.transiciones_estado group by rol) x),
  'total_filas', (select count(*) from public.transiciones_estado),
  'hash_matriz',
    (select md5(string_agg(origen::text || '>' || destino::text || ':' || rol || ':' || requiere_motivo::text, ','
                           order by origen, destino, rol))
       from public.transiciones_estado),
  'tabla_con_rls_y_sin_politicas',
    (select c.relrowsecurity and not exists (select 1 from pg_policies where tablename = 'transiciones_estado')
       from pg_class c where c.oid = 'public.transiciones_estado'::regclass),
  'tabla_sin_acceso_de_la_app',
    not (has_table_privilege('anon', 'public.transiciones_estado', 'select')
      or has_table_privilege('authenticated', 'public.transiciones_estado', 'select')),
  'funcion',
    (select jsonb_build_object(
              'security_definer', p.prosecdef,
              'search_path_fijo', coalesce(p.proconfig::text like '%search_path%', false),
              'search_path', p.proconfig,
              'incluye_pg_temp', coalesce(p.proconfig::text like '%pg_temp%', false),
              'ejecuta_public', has_function_privilege('public', p.oid, 'execute'),
              'ejecuta_anon', has_function_privilege('anon', p.oid, 'execute'),
              'ejecuta_authenticated', has_function_privilege('authenticated', p.oid, 'execute'),
              'ejecuta_service_role', has_function_privilege('service_role', p.oid, 'execute'))
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio'),
  'ok',
    (select count(*) = 86 from public.transiciones_estado)
    and (select md5(string_agg(origen::text || '>' || destino::text || ':' || rol || ':' || requiere_motivo::text, ','
                               order by origen, destino, rol)) = 'b4ec1fd26c3f510886b1175a90ef7af2'
           from public.transiciones_estado)
    and (select p.prosecdef and coalesce(p.proconfig::text like '%search_path%', false)
                and coalesce(p.proconfig::text like '%pg_temp%', false)
                and not has_function_privilege('public', p.oid, 'execute')
                and not has_function_privilege('anon', p.oid, 'execute')
                and not has_function_privilege('authenticated', p.oid, 'execute')
                and has_function_privilege('service_role', p.oid, 'execute')
           from pg_proc p
          where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio')
) as verificacion_m2;
