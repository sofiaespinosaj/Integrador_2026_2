-- HU15 · E · VERIFICACIÓN (solo lectura, un JSON). Esperado: "todo_ok": true
select jsonb_build_object(
  'tabla', to_regclass('public.notificaciones') is not null,
  'columnas', (
    select jsonb_agg(a.attname::text order by a.attnum)
      from pg_attribute a where a.attrelid = 'public.notificaciones'::regclass and a.attnum > 0 and not a.attisdropped),
  'fk_servicio_cascade', exists (
    select 1 from pg_constraint k where k.contype = 'f' and k.conrelid = 'public.notificaciones'::regclass
       and k.confrelid = 'public.servicios'::regclass and k.confdeltype = 'c'),
  'fk_a_auth_users', exists (
    select 1 from pg_constraint k where k.contype = 'f' and k.conrelid = 'public.notificaciones'::regclass and k.confrelid = 'auth.users'::regclass),
  'rls', (select c.relrowsecurity from pg_class c where c.oid = 'public.notificaciones'::regclass),
  'politicas', (select jsonb_agg(p.policyname::text order by p.policyname) from pg_policies p where p.schemaname = 'public' and p.tablename = 'notificaciones'),
  'privilegios_efectivos', jsonb_build_object(
    'anon', (case when has_table_privilege('anon', 'public.notificaciones', 'SELECT') then 'S' else '' end)
         || (case when has_table_privilege('anon', 'public.notificaciones', 'INSERT') then 'I' else '' end)
         || (case when has_table_privilege('anon', 'public.notificaciones', 'UPDATE') then 'U' else '' end)
         || (case when has_table_privilege('anon', 'public.notificaciones', 'DELETE') then 'D' else '' end),
    'authenticated', (case when has_table_privilege('authenticated', 'public.notificaciones', 'SELECT') then 'S' else '' end)
         || (case when has_table_privilege('authenticated', 'public.notificaciones', 'INSERT') then 'I' else '' end)
         || (case when has_table_privilege('authenticated', 'public.notificaciones', 'DELETE') then 'D' else '' end),
    'authenticated_update_leida_at', has_column_privilege('authenticated', 'public.notificaciones', 'leida_at', 'UPDATE'),
    'service_role_update_leida_at', has_column_privilege('service_role', 'public.notificaciones', 'leida_at', 'UPDATE'),
    'service_role_update_texto', has_column_privilege('service_role', 'public.notificaciones', 'texto', 'UPDATE'),
    'service_role', (case when has_table_privilege('service_role', 'public.notificaciones', 'SELECT') then 'S' else '' end)
         || (case when has_table_privilege('service_role', 'public.notificaciones', 'INSERT') then 'I' else '' end)
         || (case when has_table_privilege('service_role', 'public.notificaciones', 'UPDATE') then 'U' else '' end)
         || (case when has_table_privilege('service_role', 'public.notificaciones', 'DELETE') then 'D' else '' end)),
  'triggers', (select jsonb_agg(t.tgname::text order by t.tgname) from pg_trigger t where t.tgrelid = 'public.notificaciones'::regclass and not t.tgisinternal),
  'en_realtime', exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notificaciones'),
  'todo_ok', (
    to_regclass('public.notificaciones') is not null
    and exists (select 1 from pg_constraint k where k.contype = 'f' and k.conrelid = 'public.notificaciones'::regclass and k.confrelid = 'public.servicios'::regclass and k.confdeltype = 'c')
    and (select c.relrowsecurity from pg_class c where c.oid = 'public.notificaciones'::regclass)
    and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'notificaciones') = 1
    and not has_table_privilege('anon', 'public.notificaciones', 'SELECT')
    and has_table_privilege('authenticated', 'public.notificaciones', 'SELECT')
    and not has_table_privilege('authenticated', 'public.notificaciones', 'INSERT')
    and not has_table_privilege('authenticated', 'public.notificaciones', 'DELETE')
    and not has_column_privilege('authenticated', 'public.notificaciones', 'leida_at', 'UPDATE')
    and has_column_privilege('service_role', 'public.notificaciones', 'leida_at', 'UPDATE')
    and not has_column_privilege('service_role', 'public.notificaciones', 'texto', 'UPDATE')
    and has_table_privilege('service_role', 'public.notificaciones', 'INSERT')
    and not has_table_privilege('service_role', 'public.notificaciones', 'DELETE')
    and (select count(*) from pg_trigger t where t.tgrelid = 'public.notificaciones'::regclass and t.tgname in ('hu15_notificacion_upd', 'hu15_notificacion_trunc')) = 2
    and exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notificaciones')
  )
) as verificacion_e;
