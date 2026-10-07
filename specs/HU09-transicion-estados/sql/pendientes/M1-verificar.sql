-- HU09 · M1 · VERIFICACIÓN (solo lectura, un JSON). Esperado: "ok": true
select jsonb_build_object(
  'columnas_nuevas',
    (select coalesce(jsonb_agg(jsonb_build_object('columna', column_name, 'tipo', udt_name, 'nullable', is_nullable)
              order by column_name), '[]'::jsonb)
       from information_schema.columns
      where table_schema = 'public' and table_name = 'historial_estados' and column_name in ('actor', 'rol', 'motivo')),
  'checks',
    (select coalesce(jsonb_agg(conname order by conname), '[]'::jsonb)
       from pg_constraint where conrelid = 'public.historial_estados'::regclass and contype = 'c'),
  'sin_fk_en_actor',
    not exists (select 1 from pg_constraint k
                 where k.conrelid = 'public.historial_estados'::regclass and k.contype = 'f'
                   and k.conkey @> array[(select attnum from pg_attribute
                                           where attrelid = 'public.historial_estados'::regclass and attname = 'actor')]),
  'trigger_lee_variables_y_clock',
    (select p.prosrc like '%motor.servicio%' and p.prosrc like '%clock_timestamp%'
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'registrar_cambio_estado'),
  -- md5 del cuerpo: antes 0c1e4d77789977d19174e60fb2f1dabc · después ed8f36533213c11908874af4a9f42170
  'md5_registrar_cambio_estado',
    (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'registrar_cambio_estado'),
  'search_path_trigger',
    (select p.proconfig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'registrar_cambio_estado'),
  'trigger_sigue_security_definer',
    (select p.prosecdef from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'registrar_cambio_estado'),
  'trigger_sigue_activo',
    (select count(*) = 1 from pg_trigger where tgname = 'servicios_historial' and tgenabled = 'O'),
  'privilegios_de_escritura_de_la_app',
    (select coalesce(jsonb_agg(r.rol || ':' || p), '[]'::jsonb)
       from (values ('anon'), ('authenticated')) r(rol)
       cross join unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
      where has_table_privilege(r.rol, 'public.historial_estados', p)),
  'politicas',
    (select coalesce(jsonb_agg(policyname || ':' || cmd order by policyname), '[]'::jsonb)
       from pg_policies where schemaname = 'public' and tablename = 'historial_estados'),
  'ok',
    (select count(*) = 3 from information_schema.columns
      where table_schema = 'public' and table_name = 'historial_estados' and column_name in ('actor', 'rol', 'motivo'))
    and (select md5(replace(p.prosrc, E'\r', '')) = 'ed8f36533213c11908874af4a9f42170' and p.prosecdef
                and coalesce(p.proconfig::text like '%pg_temp%', false)
           from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'registrar_cambio_estado')
    and not exists (select 1 from (values ('anon'), ('authenticated')) r(rol)
                     cross join unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
                    where has_table_privilege(r.rol, 'public.historial_estados', p))
    and (select array_agg(policyname::text order by policyname) = array['admin_ve_historial', 'participantes_ven_historial']
           from pg_policies where schemaname = 'public' and tablename = 'historial_estados')
) as verificacion_m1;
