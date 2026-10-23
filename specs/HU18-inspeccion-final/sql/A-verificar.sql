-- HU18 · A · VERIFICACIÓN (SOLO LECTURA, un JSON)   (NO EJECUTADA — la ejecuta Sofía)
-- Se ejecuta DESPUÉS de supabase/migrations/20261021000000_hu18_a_excepciones.sql. Esperado: "todo_ok": true
-- Los privilegios se comprueban con has_table_privilege / has_function_privilege (lo EFECTIVO, incluidos los que Supabase da por
-- defecto), no solo con lo que lista information_schema. No escribe nada.
select jsonb_build_object(
  'columnas', (
    select coalesce(jsonb_agg(jsonb_build_object('c', a.attname::text, 'tipo', format_type(a.atttypid, a.atttypmod), 'not_null', a.attnotnull)
                              order by a.attnum), '[]'::jsonb)
      from pg_attribute a
     where a.attrelid = 'public.inspeccion_excepciones'::regclass and a.attnum > 0 and not a.attisdropped),
  'checks', (
    select coalesce(jsonb_agg(k.conname::text order by k.conname::text), '[]'::jsonb)
      from pg_constraint k where k.contype = 'c' and k.conrelid = 'public.inspeccion_excepciones'::regclass),
  'clave_foranea_cascade', (
    select coalesce(bool_and(k.confdeltype = 'c' and k.confrelid = 'public.inspecciones'::regclass), false)
      from pg_constraint k where k.contype = 'f' and k.conrelid = 'public.inspeccion_excepciones'::regclass),
  'claves_foraneas_total', (
    select count(*) from pg_constraint k where k.contype = 'f' and k.conrelid = 'public.inspeccion_excepciones'::regclass),
  'indices', (
    select coalesce(jsonb_agg(i.indexname::text order by i.indexname::text), '[]'::jsonb)
      from pg_indexes i where i.schemaname = 'public' and i.tablename = 'inspeccion_excepciones'),
  'indice_unico_parcial', (
    select i.indexdef from pg_indexes i
     where i.schemaname = 'public' and i.indexname = 'inspeccion_excepciones_activa_uq'),
  'rls', (select c.relrowsecurity from pg_class c where c.oid = 'public.inspeccion_excepciones'::regclass),
  'politicas', (
    select coalesce(jsonb_agg(p.policyname::text order by p.policyname::text), '[]'::jsonb)
      from pg_policies p where p.schemaname = 'public' and p.tablename = 'inspeccion_excepciones'),
  'privilegios_efectivos', (
    select jsonb_object_agg(r.rol,
             (case when has_table_privilege(r.rol, 'public.inspeccion_excepciones', 'SELECT') then 'S' else '' end)
          || (case when has_table_privilege(r.rol, 'public.inspeccion_excepciones', 'INSERT') then 'I' else '' end)
          || (case when has_table_privilege(r.rol, 'public.inspeccion_excepciones', 'UPDATE') then 'U' else '' end)
          || (case when has_table_privilege(r.rol, 'public.inspeccion_excepciones', 'DELETE') then 'D' else '' end)
          || (case when has_table_privilege(r.rol, 'public.inspeccion_excepciones', 'TRUNCATE') then 'T' else '' end)
          || (case when has_table_privilege(r.rol, 'public.inspeccion_excepciones', 'REFERENCES') then 'R' else '' end)
          || (case when has_table_privilege(r.rol, 'public.inspeccion_excepciones', 'TRIGGER') then 'G' else '' end))
      from (values ('anon'), ('authenticated'), ('service_role')) r(rol)),
  'triggers_excepciones', (
    select coalesce(jsonb_agg(g.tgname::text order by g.tgname::text), '[]'::jsonb)
      from pg_trigger g where g.tgrelid = 'public.inspeccion_excepciones'::regclass and not g.tgisinternal),
  'triggers_inspecciones', (
    select coalesce(jsonb_agg(g.tgname::text order by g.tgname::text), '[]'::jsonb)
      from pg_trigger g where g.tgrelid = 'public.inspecciones'::regclass and not g.tgisinternal),
  'funciones_trigger_sin_execute_para_la_app', (
    select coalesce(bool_and(not has_function_privilege(r.rol, f.firma, 'EXECUTE')), false)
      from (values ('public.hu18_excepcion_antes_insert()'), ('public.hu18_excepcion_antes_update()'),
                   ('public.hu18_excepcion_antes_delete()'), ('public.hu18_bloquear_truncate()'),
                   ('public.hu18_inspeccion_final_antes_update()')) f(firma)
      cross join (values ('anon'), ('authenticated')) r(rol)),
  'columnas_inspecciones', (
    select coalesce(jsonb_agg(c.column_name::text order by c.ordinal_position), '[]'::jsonb)
      from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'inspecciones'),
  'objetos_de_hu13_intactos', jsonb_build_object(
    'trigger_hu13_inspeccion_upd', exists (select 1 from pg_trigger g where g.tgrelid = 'public.inspecciones'::regclass and g.tgname = 'hu13_inspeccion_upd'),
    'trigger_hu13_foto_upd', exists (select 1 from pg_trigger g where g.tgrelid = 'public.inspeccion_fotos'::regclass and g.tgname = 'hu13_foto_upd'),
    'hu13_cerrar_inspeccion', (to_regprocedure('public.hu13_cerrar_inspeccion(uuid, uuid, text[], integer)') is not null)),
  'todo_ok',
      -- Tabla con las 9 columnas esperadas.
      (select count(*) = 9 from pg_attribute a
        where a.attrelid = 'public.inspeccion_excepciones'::regclass and a.attnum > 0 and not a.attisdropped)
  -- Los 4 CHECK con nombre.
  and (select count(*) = 4 from pg_constraint k
        where k.contype = 'c' and k.conrelid = 'public.inspeccion_excepciones'::regclass
          and k.conname in ('inspeccion_excepciones_angulo_check', 'inspeccion_excepciones_motivo_check',
                            'inspeccion_excepciones_estado_check', 'inspeccion_excepciones_retiro_check'))
  -- Una sola FK, hacia inspecciones, en cascada; ninguna hacia auth.users.
  and (select count(*) = 1 from pg_constraint k where k.contype = 'f' and k.conrelid = 'public.inspeccion_excepciones'::regclass
         and k.confdeltype = 'c' and k.confrelid = 'public.inspecciones'::regclass)
  and (select count(*) = 1 from pg_constraint k where k.contype = 'f' and k.conrelid = 'public.inspeccion_excepciones'::regclass)
  -- Índice único parcial de activas.
  and exists (select 1 from pg_indexes i where i.schemaname = 'public' and i.indexname = 'inspeccion_excepciones_activa_uq'
                and i.indexdef ilike '%UNIQUE%' and i.indexdef ilike '%inspeccion_id, angulo%' and i.indexdef ilike '%activa%')
  -- RLS activa y exactamente las dos políticas de lectura.
  and (select c.relrowsecurity from pg_class c where c.oid = 'public.inspeccion_excepciones'::regclass)
  and (select coalesce(array_agg(p.policyname::text order by p.policyname::text), '{}') = array['admin_ve_excepciones', 'conductor_asignado_ve_excepciones']
         from pg_policies p where p.schemaname = 'public' and p.tablename = 'inspeccion_excepciones')
  -- Privilegios efectivos: anon nada; authenticated solo SELECT; service_role SELECT, INSERT y UPDATE (sin DELETE ni TRUNCATE).
  and not (has_table_privilege('anon', 'public.inspeccion_excepciones', 'SELECT') or has_table_privilege('anon', 'public.inspeccion_excepciones', 'INSERT')
        or has_table_privilege('anon', 'public.inspeccion_excepciones', 'UPDATE') or has_table_privilege('anon', 'public.inspeccion_excepciones', 'DELETE')
        or has_table_privilege('anon', 'public.inspeccion_excepciones', 'TRUNCATE'))
  and has_table_privilege('authenticated', 'public.inspeccion_excepciones', 'SELECT')
  and not (has_table_privilege('authenticated', 'public.inspeccion_excepciones', 'INSERT') or has_table_privilege('authenticated', 'public.inspeccion_excepciones', 'UPDATE')
        or has_table_privilege('authenticated', 'public.inspeccion_excepciones', 'DELETE') or has_table_privilege('authenticated', 'public.inspeccion_excepciones', 'TRUNCATE'))
  and has_table_privilege('service_role', 'public.inspeccion_excepciones', 'SELECT')
  and has_table_privilege('service_role', 'public.inspeccion_excepciones', 'INSERT')
  and has_table_privilege('service_role', 'public.inspeccion_excepciones', 'UPDATE')
  and not (has_table_privilege('service_role', 'public.inspeccion_excepciones', 'DELETE') or has_table_privilege('service_role', 'public.inspeccion_excepciones', 'TRUNCATE'))
  -- Los 4 triggers de la tabla y el de inspecciones.
  and (select coalesce(array_agg(g.tgname::text order by g.tgname::text), '{}') = array['hu18_excepcion_del', 'hu18_excepcion_ins', 'hu18_excepcion_trunc', 'hu18_excepcion_upd']
         from pg_trigger g where g.tgrelid = 'public.inspeccion_excepciones'::regclass and not g.tgisinternal)
  and exists (select 1 from pg_trigger g where g.tgrelid = 'public.inspecciones'::regclass and g.tgname = 'hu18_inspeccion_final_upd' and not g.tgisinternal)
  -- Funciones de trigger sin EXECUTE para la app.
  and (select coalesce(bool_and(not has_function_privilege(r.rol, f.firma, 'EXECUTE')), false)
         from (values ('public.hu18_excepcion_antes_insert()'), ('public.hu18_excepcion_antes_update()'), ('public.hu18_excepcion_antes_delete()'),
                      ('public.hu18_bloquear_truncate()'), ('public.hu18_inspeccion_final_antes_update()')) f(firma)
         cross join (values ('anon'), ('authenticated')) r(rol))
  -- Lo de HU13 sigue en su sitio, y las columnas que exceptúa el trigger de D21 existen.
  and exists (select 1 from pg_trigger g where g.tgrelid = 'public.inspecciones'::regclass and g.tgname = 'hu13_inspeccion_upd')
  and exists (select 1 from pg_trigger g where g.tgrelid = 'public.inspeccion_fotos'::regclass and g.tgname = 'hu13_foto_upd')
  and (to_regprocedure('public.hu13_cerrar_inspeccion(uuid, uuid, text[], integer)') is not null)
  and (select count(*) = 2 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'inspecciones'
         and c.column_name in ('correcciones_cliente', 'observaciones_conductor'))
  and not exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'inspecciones' and c.column_name = 'updated_at')
) as resultado;
