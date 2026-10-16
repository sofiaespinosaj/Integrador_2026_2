-- HU13 · Consulta de SOLO LECTURA (2/2). Un único JSON, sin datos personales ni contenido de filas.
-- Cubre inspecciones, inspeccion_fotos y evidencias_lavado. Pegar el resultado completo.
with t(nombre) as (values ('inspecciones'), ('inspeccion_fotos'), ('evidencias_lavado'))
select jsonb_pretty(jsonb_object_agg(t.nombre, jsonb_build_object(
  'filas', (xpath('/row/c/text()',
             query_to_xml(format('select count(*) as c from public.%I', t.nombre), false, true, '')))[1]::text::bigint,
  'rls_activa', c.relrowsecurity,
  'rls_forzada', c.relforcerowsecurity,
  'columnas', (select jsonb_agg(jsonb_build_object(
      'c', a.attname, 'tipo', format_type(a.atttypid, a.atttypmod), 'not_null', a.attnotnull,
      'default', pg_get_expr(d.adbin, d.adrelid)) order by a.attnum)
    from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped),
  'politicas', (select coalesce(jsonb_agg(jsonb_build_object(
      'nombre', p.policyname, 'comando', p.cmd, 'roles', p.roles, 'permisiva', p.permissive,
      'using', p.qual, 'with_check', p.with_check) order by p.policyname), '[]'::jsonb)
    from pg_policies p where p.schemaname = 'public' and p.tablename = t.nombre),
  'restricciones', (select coalesce(jsonb_agg(jsonb_build_object(
      'nombre', k.conname, 'tipo', k.contype, 'definicion', pg_get_constraintdef(k.oid)) order by k.conname), '[]'::jsonb)
    from pg_constraint k where k.conrelid = c.oid),
  'indices', (select coalesce(jsonb_agg(i.indexdef order by i.indexname), '[]'::jsonb)
    from pg_indexes i where i.schemaname = 'public' and i.tablename = t.nombre),
  'triggers', (select coalesce(jsonb_agg(jsonb_build_object(
      'nombre', g.tgname, 'definicion', pg_get_triggerdef(g.oid), 'habilitado', g.tgenabled) order by g.tgname), '[]'::jsonb)
    from pg_trigger g where g.tgrelid = c.oid and not g.tgisinternal),
  'privilegios', (select jsonb_object_agg(r.rol, (
      select jsonb_agg(pv.priv order by pv.priv) from unnest(array['SELECT','INSERT','UPDATE','DELETE']) as pv(priv)
      where has_table_privilege(r.rol, c.oid, pv.priv)))
    from unnest(array['anon','authenticated','service_role']) as r(rol)),
  'fks_entrantes', (select coalesce(jsonb_agg(jsonb_build_object(
      'tabla', k.conrelid::regclass::text, 'definicion', pg_get_constraintdef(k.oid)) order by k.conrelid::regclass::text), '[]'::jsonb)
    from pg_constraint k where k.confrelid = c.oid and k.contype = 'f')
)) || jsonb_build_object('enum_inspecciones_tipo', (
    select coalesce(jsonb_agg(e.enumlabel order by e.enumsortorder), '[]'::jsonb)
    from pg_attribute a2
    join pg_enum e on e.enumtypid = a2.atttypid
    where a2.attrelid = 'public.inspecciones'::regclass and a2.attname = 'tipo'))) as resultado
from t join pg_class c on c.oid = ('public.' || t.nombre)::regclass;
