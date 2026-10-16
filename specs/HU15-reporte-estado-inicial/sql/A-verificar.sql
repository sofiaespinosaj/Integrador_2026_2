-- HU15 · A · VERIFICACIÓN (solo lectura, un JSON). Esperado: "todo_ok": true
-- Los privilegios se comprueban con has_table_privilege (lo EFECTIVO, incluidos los que Supabase da por defecto), no solo con lo que
-- lista information_schema.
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
  -- Privilegios EFECTIVOS por rol y tabla: un 1 en cada letra que SÍ tiene (S select, I insert, U update, D delete, T truncate,
  -- R references, G trigger).
  'privilegios_efectivos', (
    select jsonb_object_agg(x.rol || '.' || x.tabla,
             (case when has_table_privilege(x.rol, x.tabla, 'SELECT') then 'S' else '' end)
          || (case when has_table_privilege(x.rol, x.tabla, 'INSERT') then 'I' else '' end)
          || (case when has_table_privilege(x.rol, x.tabla, 'UPDATE') then 'U' else '' end)
          || (case when has_table_privilege(x.rol, x.tabla, 'DELETE') then 'D' else '' end)
          || (case when has_table_privilege(x.rol, x.tabla, 'TRUNCATE') then 'T' else '' end)
          || (case when has_table_privilege(x.rol, x.tabla, 'REFERENCES') then 'R' else '' end)
          || (case when has_table_privilege(x.rol, x.tabla, 'TRIGGER') then 'G' else '' end))
      from (select r.rol, t.tabla
              from (values ('anon'), ('authenticated'), ('service_role')) r(rol)
              cross join (values ('public.reportes_estado_inicial'), ('public.reporte_hallazgos')) t(tabla)) x),
  'inspecciones_intacta', (
    select count(*) = 4 from information_schema.columns c
     where c.table_schema = 'public' and c.table_name = 'inspecciones'
       and c.column_name in ('reporte_ia', 'correcciones_cliente', 'aceptado_cliente_at', 'observaciones_conductor')),
  'todo_ok',
      -- RLS activa y sin políticas.
      (select count(*) = 2 from pg_class c
        where c.oid in ('public.reportes_estado_inicial'::regclass, 'public.reporte_hallazgos'::regclass) and c.relrowsecurity)
  and (select count(*) = 0 from pg_policies p where p.schemaname = 'public' and p.tablename in ('reportes_estado_inicial', 'reporte_hallazgos'))
  -- anon y authenticated: NINGÚN privilegio (ni siquiera SELECT) en ninguna de las dos tablas.
  and not exists (
    select 1
      from (values ('anon'), ('authenticated')) r(rol)
      cross join (values ('public.reportes_estado_inicial'), ('public.reporte_hallazgos')) t(tabla)
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(priv)
     where has_table_privilege(r.rol, t.tabla, p.priv))
  -- service_role: SELECT, INSERT y UPDATE sí; DELETE, TRUNCATE, REFERENCES y TRIGGER NO.
  and (select bool_and(has_table_privilege('service_role', t.tabla, 'SELECT')
                       and has_table_privilege('service_role', t.tabla, 'INSERT')
                       and has_table_privilege('service_role', t.tabla, 'UPDATE'))
         from (values ('public.reportes_estado_inicial'), ('public.reporte_hallazgos')) t(tabla))
  and not exists (
    select 1
      from (values ('public.reportes_estado_inicial'), ('public.reporte_hallazgos')) t(tabla)
      cross join (values ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(priv)
     where has_table_privilege('service_role', t.tabla, p.priv))
  -- 4 claves foráneas, todas ON DELETE CASCADE.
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
