-- HU15 · C · VERIFICACIÓN (solo lectura, un JSON). Esperado: "todo_ok": true
-- El comportamiento (ES424 para el conductor sin reporte aceptado; el admin con motivo pasa) lo prueba prueba-ejecutable.sql (C01–C03).
select jsonb_build_object(
  'md5_sin_cr', (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p
                  where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio'),
  'security_definer', (select p.prosecdef from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio'),
  'config', (select p.proconfig::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio'),
  'filas_matriz', (select count(*) from public.transiciones_estado),
  'todo_ok',
      (select md5(replace(p.prosrc, E'\r', '')) = '665474b64b768d8cf14ca31db1d02ed2' from pg_proc p
        where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio')
  and (select p.prosecdef and p.proconfig::text like '%pg_temp%' and position('ES424' in p.prosrc) > 0
         from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio')
  and (select has_function_privilege('service_role', p.oid, 'execute')
              and not has_function_privilege('anon', p.oid, 'execute')
              and not has_function_privilege('authenticated', p.oid, 'execute')
         from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio')
  -- La matriz no cambió: 86 filas y el conductor sigue entrando a en_camino_lavadero solo desde inspeccion_inicial.
  and (select count(*) = 86 from public.transiciones_estado)
  and (select count(*) = 1 from public.transiciones_estado t where t.rol = 'conductor' and t.destino::text = 'en_camino_lavadero')
) as verificacion_c;
