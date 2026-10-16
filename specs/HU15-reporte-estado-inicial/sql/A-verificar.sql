-- HU15 · A · VERIFICACIÓN (solo lectura, un JSON). Esperado: "todo_ok": true
select jsonb_build_object(
  'columnas', (
    select coalesce(jsonb_object_agg(t.tabla, t.cols), '{}'::jsonb) from (
      select a.attrelid::regclass::text as tabla,
             jsonb_agg(jsonb_build_object('c', a.attname::text, 'tipo', format_type(a.atttypid, a.atttypmod), 'not_null', a.attnotnull)
                       order by a.attnum) as cols
        from pg_attribute a
       where a.attrelid in ('public.reportes_estado_inicial'::regclass, 'public.reporte_hallazgos'::regclass)
         and a.attnum > 0 and not a.attisdropped
       group by a.attrelid) t),
  'checks', (
    select coalesce(jsonb_agg(k.conname::text order by k.conname::text), '[]'::jsonb)
      from pg_constraint k
     where k.contype = 'c' and k.conrelid in ('public.reportes_estado_inicial'::regclass, 'public.reporte_hallazgos'::regclass)),
  'claves_foraneas', (
    select coalesce(jsonb_agg(jsonb_build_object('tabla', k.conrelid::regclass::text, 'hacia', k.confrelid::regclass::text,
             'on_delete', k.confdeltype::text) order by k.conrelid::regclass::text, k.confrelid::regclass::text), '[]'::jsonb)
      from pg_constraint k
     where k.contype = 'f' and k.conrelid in ('public.reportes_estado_inicial'::regclass, 'public.reporte_hallazgos'::regclass)),
  'indices', (
    select coalesce(jsonb_agg(i.indexname::text order by i.indexname::text), '[]'::jsonb)
      from pg_indexes i where i.schemaname = 'public' and i.tablename in ('reportes_estado_inicial', 'reporte_hallazgos')),
  'rls', (
    select jsonb_object_agg(c.relname::text, c.relrowsecurity)
      from pg_class c where c.oid in ('public.reportes_estado_inicial'::regclass, 'public.reporte_hallazgos'::regclass)),
  'politicas', (
    select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename in ('reportes_estado_inicial', 'reporte_hallazgos')),
  'privilegios', (
    select coalesce(jsonb_agg(jsonb_build_object('tabla', g.table_name::text, 'rol', g.grantee::text, 'privilegio', g.privilege_type::text)
             order by g.table_name::text, g.grantee::text, g.privilege_type::text), '[]'::jsonb)
      from information_schema.role_table_grants g
     where g.table_schema = 'public' and g.table_name in ('reportes_estado_inicial', 'reporte_hallazgos')
       and g.grantee in ('anon', 'authenticated', 'service_role')),
  'inspecciones_intacta', (
    select count(*) = 4 from information_schema.columns c
     where c.table_schema = 'public' and c.table_name = 'inspecciones'
       and c.column_name in ('reporte_ia', 'correcciones_cliente', 'aceptado_cliente_at', 'observaciones_conductor')),
  'todo_ok',
      (select count(*) = 2 from pg_class c
        where c.oid in ('public.reportes_estado_inicial'::regclass, 'public.reporte_hallazgos'::regclass) and c.relrowsecurity)
  and (select count(*) = 0 from pg_policies p where p.schemaname = 'public' and p.tablename in ('reportes_estado_inicial', 'reporte_hallazgos'))
  and not exists (select 1 from information_schema.role_table_grants g
                   where g.table_schema = 'public' and g.table_name in ('reportes_estado_inicial', 'reporte_hallazgos')
                     and g.grantee in ('anon', 'authenticated'))
  and (select count(*) = 6 from information_schema.role_table_grants g
        where g.table_schema = 'public' and g.table_name in ('reportes_estado_inicial', 'reporte_hallazgos')
          and g.grantee = 'service_role' and g.privilege_type in ('SELECT', 'INSERT', 'UPDATE'))
  and not exists (select 1 from information_schema.role_table_grants g
                   where g.table_schema = 'public' and g.table_name in ('reportes_estado_inicial', 'reporte_hallazgos')
                     and g.grantee = 'service_role' and g.privilege_type in ('DELETE', 'TRUNCATE'))
  and (select count(*) = 4 from pg_constraint k
        where k.contype = 'f' and k.confdeltype = 'c'
          and k.conrelid in ('public.reportes_estado_inicial'::regclass, 'public.reporte_hallazgos'::regclass))
  and (select count(*) = 3 from pg_indexes i
        where i.schemaname = 'public' and i.indexname in ('reportes_estado_inicial_vigente_uq', 'reportes_estado_inicial_version_uq',
                                                          'reportes_estado_inicial_pkey'))
  and (select count(*) = 4 from information_schema.columns c
        where c.table_schema = 'public' and c.table_name = 'inspecciones'
          and c.column_name in ('reporte_ia', 'correcciones_cliente', 'aceptado_cliente_at', 'observaciones_conductor'))
) as verificacion_a;
