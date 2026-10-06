-- ============================================================
-- HU33 · Fase 0 · Consulta de SOLO LECTURA (una sola sentencia, un solo JSON)
--
-- Qué hace: lee el catálogo de Postgres y cuenta objetos de Storage. NO escribe nada.
-- Privacidad: no devuelve filas de personas. Los nombres de archivos de Storage salen
-- con los UUID y los números largos enmascarados (<uuid>, <n>); solo hay conteos.
-- Cómo usarla: pegar completa en el SQL Editor de Supabase, ejecutar y copiar la única
-- celda del resultado (columna diagnostico_hu33) de vuelta a Claude Code.
-- ============================================================
with
fks as (
  select c.conname,
         c.conrelid::regclass::text as tabla,
         (select array_agg(a.attname order by a.attnum)
            from pg_attribute a
           where a.attrelid = c.conrelid and a.attnum = any (c.conkey)) as columnas,
         c.confrelid::regclass::text as apunta_a,
         case c.confdeltype
           when 'a' then 'NO ACTION' when 'r' then 'RESTRICT' when 'c' then 'CASCADE'
           when 'n' then 'SET NULL'  when 'd' then 'SET DEFAULT'
         end as on_delete
    from pg_constraint c
   where c.contype = 'f'
     and c.confrelid in ('auth.users'::regclass, 'public.clientes'::regclass,
                         'public.conductores'::regclass, 'public.vehiculos'::regclass,
                         'public.servicios'::regclass)
),
unicos as (
  select tablename as tabla, indexname, indexdef
    from pg_indexes
   where schemaname = 'public'
     and indexdef ilike 'create unique index%'
),
checks as (
  select conrelid::regclass::text as tabla, conname, pg_get_constraintdef(oid) as definicion
    from pg_constraint
   where contype = 'c'
     and conrelid in ('public.clientes'::regclass, 'public.conductores'::regclass,
                      'public.servicios'::regclass, 'public.vehiculos'::regclass)
),
columnas as (
  select table_name as tabla,
         jsonb_agg(jsonb_build_object('col', column_name, 'tipo', data_type,
                                      'nulo', is_nullable, 'defecto', column_default)
                   order by ordinal_position) as cols
    from information_schema.columns
   where table_schema = 'public'
   group by table_name
),
tablas as (
  select relname as tabla, relrowsecurity as rls, reltuples::bigint as filas_estimadas
    from pg_class
   where relnamespace = 'public'::regnamespace and relkind = 'r'
),
politicas as (
  select schemaname, tablename, policyname, cmd, roles, qual, with_check
    from pg_policies
   where schemaname = 'public' or (schemaname = 'storage' and tablename = 'objects')
),
triggers as (
  select c.relnamespace::regnamespace::text || '.' || c.relname as tabla,
         t.tgname, pg_get_triggerdef(t.oid) as definicion
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
   where not t.tgisinternal
     and (c.relnamespace = 'public'::regnamespace
          or (c.relnamespace = 'auth'::regnamespace and c.relname = 'users'))
),
funciones as (
  select p.proname, p.prosecdef as security_definer,
         pg_get_function_identity_arguments(p.oid) as argumentos
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
),
funciones_de_trigger as (
  select p.proname, left(pg_get_functiondef(p.oid), 1500) as definicion
    from pg_proc p
   where p.oid in (select t.tgfoid
                     from pg_trigger t
                     join pg_class c on c.oid = t.tgrelid
                    where not t.tgisinternal
                      and (c.relnamespace = 'public'::regnamespace
                           or (c.relnamespace = 'auth'::regnamespace and c.relname = 'users')))
),
buckets as (
  select b.id, b.public as publico, b.file_size_limit, b.allowed_mime_types,
         (select count(*) from storage.objects o where o.bucket_id = b.id) as objetos,
         (select count(distinct split_part(o.name, '/', 1))
            from storage.objects o where o.bucket_id = b.id) as prefijos_distintos
    from storage.buckets b
),
patrones_storage as (
  select bucket_id,
         left(regexp_replace(
                regexp_replace(name,
                  '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}',
                  '<uuid>', 'g'),
                '[0-9]{4,}', '<n>', 'g'), 80) as patron,
         count(*) as n
    from storage.objects
   group by 1, 2
   order by n desc
   limit 40
),
documentos as (
  select tipo, version, activo, vigente_desde
    from public.documentos_legales
),
aceptaciones as (
  select tipo, version, count(*) as n
    from public.aceptaciones_politica
   group by 1, 2
),
estados_servicio as (
  select estado, count(*) as n
    from public.servicios
   group by 1
),
posibles_pagos as (
  select table_name
    from information_schema.tables
   where table_schema = 'public'
     and (table_name ilike '%pago%' or table_name ilike '%pay%' or table_name ilike '%factura%'
          or table_name ilike '%cobro%' or table_name ilike '%transac%' or table_name ilike '%reembolso%')
),
proveedores_auth as (
  select provider, count(*) as n
    from auth.identities
   group by 1
),
extensiones as (
  select extname from pg_extension
)
select jsonb_build_object(
  'fks',                 (select coalesce(jsonb_agg(to_jsonb(x) order by x.tabla, x.conname), '[]'::jsonb) from fks x),
  'indices_unicos',      (select coalesce(jsonb_agg(to_jsonb(x) order by x.tabla, x.indexname), '[]'::jsonb) from unicos x),
  'checks',              (select coalesce(jsonb_agg(to_jsonb(x) order by x.tabla, x.conname), '[]'::jsonb) from checks x),
  'columnas_public',     (select coalesce(jsonb_agg(to_jsonb(x) order by x.tabla), '[]'::jsonb) from columnas x),
  'tablas_y_rls',        (select coalesce(jsonb_agg(to_jsonb(x) order by x.tabla), '[]'::jsonb) from tablas x),
  'politicas_rls',       (select coalesce(jsonb_agg(to_jsonb(x) order by x.tablename, x.policyname), '[]'::jsonb) from politicas x),
  'triggers',            (select coalesce(jsonb_agg(to_jsonb(x) order by x.tabla, x.tgname), '[]'::jsonb) from triggers x),
  'funciones_public',    (select coalesce(jsonb_agg(to_jsonb(x) order by x.proname), '[]'::jsonb) from funciones x),
  'funciones_de_trigger',(select coalesce(jsonb_agg(to_jsonb(x) order by x.proname), '[]'::jsonb) from funciones_de_trigger x),
  'buckets',             (select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]'::jsonb) from buckets x),
  'patrones_storage',    (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from patrones_storage x),
  'documentos_legales',  (select coalesce(jsonb_agg(to_jsonb(x) order by x.tipo, x.version), '[]'::jsonb) from documentos x),
  'aceptaciones_por_tipo_version', (select coalesce(jsonb_agg(to_jsonb(x) order by x.tipo, x.version), '[]'::jsonb) from aceptaciones x),
  'estados_de_servicio', (select coalesce(jsonb_agg(to_jsonb(x) order by x.estado), '[]'::jsonb) from estados_servicio x),
  'tablas_posibles_de_pagos', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from posibles_pagos x),
  'proveedores_de_auth', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from proveedores_auth x),
  'extensiones',         (select coalesce(jsonb_agg(x.extname order by x.extname), '[]'::jsonb) from extensiones x)
) as diagnostico_hu33;
