-- HU09 · M4b · PRECONDICIÓN (solo lectura, un JSON). Ejecútala ANTES de M4b-anon-sin-acceso.sql.
-- Si "puede_ejecutarse_m4b" sale false, NO ejecutes M4b: dime el motivo.
select jsonb_build_object(
  'politicas_que_aplican_a_anon_o_public',
    (select coalesce(jsonb_agg(jsonb_build_object('tabla', p.tablename, 'politica', p.policyname, 'roles', p.roles)), '[]'::jsonb)
       from pg_policies p
      where p.schemaname = 'public' and p.tablename in ('servicios', 'historial_estados')
        and (p.roles && array['anon', 'public']::name[])),
  'vistas_que_leen_estas_tablas',
    (select coalesce(jsonb_agg(v.schemaname || '.' || v.viewname), '[]'::jsonb)
       from pg_views v
      where v.schemaname not in ('pg_catalog', 'information_schema')
        and (v.definition ilike '%servicios%' or v.definition ilike '%historial_estados%')),
  'funciones_invoker_que_leen_estas_tablas_y_anon_ejecuta',
    (select coalesce(jsonb_agg(p.proname order by p.proname), '[]'::jsonb)
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace and not p.prosecdef
        and has_function_privilege('anon', p.oid, 'execute')
        and (p.prosrc ilike '%from servicios%' or p.prosrc ilike '%from public.servicios%'
             or p.prosrc ilike '%historial_estados%')),
  'privilegios_actuales_de_anon',
    (select coalesce(jsonb_agg(t.tabla || ':' || p order by t.tabla, p), '[]'::jsonb)
       from (values ('servicios'), ('historial_estados')) t(tabla)
       cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
      where has_table_privilege('anon', 'public.' || t.tabla, p)),
  'puede_ejecutarse_m4b',
    not exists (select 1 from pg_policies p
                 where p.schemaname = 'public' and p.tablename in ('servicios', 'historial_estados')
                   and (p.roles && array['anon', 'public']::name[]))
    and not exists (select 1 from pg_views v
                     where v.schemaname not in ('pg_catalog', 'information_schema')
                       and (v.definition ilike '%servicios%' or v.definition ilike '%historial_estados%'))
) as precondicion_m4b;
