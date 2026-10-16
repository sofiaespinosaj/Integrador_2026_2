-- HU13 · Consulta de SOLO LECTURA (3/3). Un único JSON, sin datos personales ni contenido de filas.
-- Entrega (a) los md5 que usan las guardas de las migraciones A, C y D, y (b) las sentencias CREATE POLICY y GRANT
-- ya armadas para escribir las reversas. Ejecutar en el SQL Editor y pegar el resultado completo.
select jsonb_pretty(jsonb_build_object(
  -- Huella de las políticas actuales de cada tabla (misma fórmula que usan las guardas de la migración C).
  'md5_politicas', (
    select jsonb_object_agg(t.tabla, (
      select md5(coalesce(string_agg(
        p.policyname || ':' || p.cmd || ':' || array_to_string(p.roles, ',') || ':' ||
        coalesce(p.qual, '') || ':' || coalesce(p.with_check, ''), '|' order by p.policyname), ''))
      from pg_policies p where p.schemaname = 'public' and p.tablename = t.tabla))
    from (values ('inspecciones'), ('inspeccion_fotos')) t(tabla)),

  -- Sentencias para recrear las políticas tal como están hoy (reversa de la migración C).
  'crear_politicas', (
    select coalesce(jsonb_agg(format('create policy %I on public.%I as %s for %s to %s%s%s;',
        p.policyname, p.tablename, p.permissive, p.cmd, array_to_string(p.roles, ', '),
        case when p.qual is not null then ' using (' || p.qual || ')' else '' end,
        case when p.with_check is not null then ' with check (' || p.with_check || ')' else '' end)
        order by p.tablename, p.policyname), '[]'::jsonb)
    from pg_policies p where p.schemaname = 'public' and p.tablename in ('inspecciones', 'inspeccion_fotos')),

  -- Privilegios de tabla actuales (reversa de la migración C).
  'privilegios', (
    select jsonb_object_agg(t.tabla, (
      select jsonb_object_agg(r.rol, (
        select coalesce(jsonb_agg(pv order by pv), '[]'::jsonb)
        from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) pv
        where has_table_privilege(r.rol, ('public.' || t.tabla)::regclass, pv)))
      from unnest(array['anon','authenticated','service_role']) r(rol)))
    from (values ('inspecciones'), ('inspeccion_fotos')) t(tabla)),

  -- ¿inspeccion_fotos tiene llave primaria y columna id? (la migración A agrega lo que falte)
  'inspeccion_fotos_pk', (
    select jsonb_build_object(
      'tiene_pk', exists (select 1 from pg_constraint where conrelid = 'public.inspeccion_fotos'::regclass and contype = 'p'),
      'tiene_columna_id', exists (select 1 from pg_attribute where attrelid = 'public.inspeccion_fotos'::regclass
                                   and attname = 'id' and not attisdropped)) ),

  -- Cascadas que las migraciones B y verificaciones suponen (confdeltype: c = CASCADE).
  'cascadas', (
    select coalesce(jsonb_agg(jsonb_build_object('tabla', k.conrelid::regclass::text, 'referencia', k.confrelid::regclass::text,
                                                  'on_delete', k.confdeltype)), '[]'::jsonb)
    from pg_constraint k
    where k.contype = 'f' and k.conrelid in ('public.inspecciones'::regclass, 'public.inspeccion_fotos'::regclass)),

  -- Columnas NOT NULL sin default de inspecciones (para saber qué exige crear una cabecera).
  'inspecciones_not_null_sin_default', (
    select coalesce(jsonb_agg(a.attname order by a.attnum), '[]'::jsonb)
    from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = 'public.inspecciones'::regclass and a.attnum > 0 and not a.attisdropped
      and a.attnotnull and d.adbin is null),

  -- Funciones de las que dependen las políticas nuevas.
  'funciones_base', (
    select coalesce(jsonb_agg(jsonb_build_object('nombre', p.proname, 'security_definer', p.prosecdef,
        'md5_sin_cr', md5(replace(p.prosrc, E'\r', ''))) order by p.proname), '[]'::jsonb)
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('es_admin', 'es_usuario_app')),

  -- Políticas de storage.objects que no se limitan a un bucket (podrían abrir el bucket nuevo).
  'politicas_storage_sin_bucket', (
    select coalesce(jsonb_agg(p.policyname order by p.policyname), '[]'::jsonb)
    from pg_policies p
    where p.schemaname = 'storage' and p.tablename = 'objects'
      and coalesce(p.qual, '') || coalesce(p.with_check, '') not like '%bucket_id%'),

  -- Triggers existentes en las dos tablas (para no chocar con los nombres nuevos).
  'triggers', (
    select coalesce(jsonb_agg(g.tgname order by g.tgname), '[]'::jsonb)
    from pg_trigger g where g.tgrelid in ('public.inspecciones'::regclass, 'public.inspeccion_fotos'::regclass)
      and not g.tgisinternal)
)) as resultado;
