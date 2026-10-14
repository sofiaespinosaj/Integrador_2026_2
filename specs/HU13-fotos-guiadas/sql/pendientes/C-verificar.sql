-- HU13 · C · VERIFICACIÓN (solo lectura, un JSON). Esperado: "todo_ok": true
-- Que un token de cliente y uno de otro conductor no lean ni escriban lo prueba prueba-ejecutable.sql (ok_permisos).
select jsonb_build_object(
  'privilegios_de_escritura_de_la_app', (
    select coalesce(jsonb_agg(t.tabla || ':' || r.rol || ':' || p), '[]'::jsonb)
    from (values ('inspecciones'), ('inspeccion_fotos')) t(tabla)
    cross join (values ('anon'), ('authenticated')) r(rol)
    cross join unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
    where has_table_privilege(r.rol, ('public.' || t.tabla)::regclass, p)),
  'select_authenticated', jsonb_build_object(
    'inspecciones', has_table_privilege('authenticated', 'public.inspecciones', 'SELECT'),
    'inspeccion_fotos', has_table_privilege('authenticated', 'public.inspeccion_fotos', 'SELECT')),
  'anon_select', jsonb_build_object(
    'inspecciones', has_table_privilege('anon', 'public.inspecciones', 'SELECT'),
    'inspeccion_fotos', has_table_privilege('anon', 'public.inspeccion_fotos', 'SELECT')),
  'politicas', (
    select coalesce(jsonb_agg(p.tablename || '.' || p.policyname || ':' || p.cmd order by p.tablename, p.policyname), '[]'::jsonb)
    from pg_policies p where p.schemaname = 'public' and p.tablename in ('inspecciones', 'inspeccion_fotos')),
  'rls_activa', (
    select jsonb_object_agg(c.relname, c.relrowsecurity) from pg_class c
    where c.oid in ('public.inspecciones'::regclass, 'public.inspeccion_fotos'::regclass)),
  'service_role_conserva_privilegios', (
    select bool_and(has_table_privilege('service_role', t.oid, p))
    from (values ('public.inspecciones'::regclass), ('public.inspeccion_fotos'::regclass)) t(oid)
    cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p),
  'todo_ok',
      not exists (select 1 from (values ('inspecciones'), ('inspeccion_fotos')) t(tabla)
                    cross join (values ('anon'), ('authenticated')) r(rol)
                    cross join unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
                   where has_table_privilege(r.rol, ('public.' || t.tabla)::regclass, p))
  and has_table_privilege('authenticated', 'public.inspecciones', 'SELECT')
  and has_table_privilege('authenticated', 'public.inspeccion_fotos', 'SELECT')
  and not has_table_privilege('anon', 'public.inspecciones', 'SELECT')
  and not has_table_privilege('anon', 'public.inspeccion_fotos', 'SELECT')
  and (select array_agg(p.policyname::text order by p.policyname) = array['admin_ve_inspeccion', 'conductor_asignado_ve_inspeccion']
         from pg_policies p where p.schemaname = 'public' and p.tablename = 'inspecciones')
  and (select array_agg(p.policyname::text order by p.policyname) = array['admin_ve_fotos', 'conductor_asignado_ve_fotos']
         from pg_policies p where p.schemaname = 'public' and p.tablename = 'inspeccion_fotos')
  and not exists (select 1 from pg_policies q where q.schemaname = 'public' and q.tablename in ('inspecciones', 'inspeccion_fotos') and q.cmd <> 'SELECT')
  and (select bool_and(c.relrowsecurity) from pg_class c
        where c.oid in ('public.inspecciones'::regclass, 'public.inspeccion_fotos'::regclass))
  and (select bool_and(has_table_privilege('service_role', t.oid, p))
         from (values ('public.inspecciones'::regclass), ('public.inspeccion_fotos'::regclass)) t(oid)
         cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p)
) as verificacion_c;
