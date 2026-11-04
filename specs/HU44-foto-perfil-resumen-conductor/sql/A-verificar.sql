-- HU44 · A · VERIFICACIÓN (solo lectura, un JSON; NO EJECUTADA — la ejecuta Sofía). Esperado: "todo_ok": true
select jsonb_build_object(
  'tabla_existe',        to_regclass('public.fotos_perfil') is not null,
  'rls_activa',          (select c.relrowsecurity from pg_class c where c.oid = 'public.fotos_perfil'::regclass),
  'politicas',           (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'fotos_perfil'),
  'anon_puede',          jsonb_build_object(
      'select', has_table_privilege('anon', 'public.fotos_perfil', 'select'),
      'insert', has_table_privilege('anon', 'public.fotos_perfil', 'insert'),
      'update', has_table_privilege('anon', 'public.fotos_perfil', 'update'),
      'delete', has_table_privilege('anon', 'public.fotos_perfil', 'delete')),
  'authenticated_puede', jsonb_build_object(
      'select', has_table_privilege('authenticated', 'public.fotos_perfil', 'select'),
      'insert', has_table_privilege('authenticated', 'public.fotos_perfil', 'insert'),
      'update', has_table_privilege('authenticated', 'public.fotos_perfil', 'update'),
      'delete', has_table_privilege('authenticated', 'public.fotos_perfil', 'delete')),
  'service_role_puede',  jsonb_build_object(
      'select', has_table_privilege('service_role', 'public.fotos_perfil', 'select'),
      'insert', has_table_privilege('service_role', 'public.fotos_perfil', 'insert'),
      'update', has_table_privilege('service_role', 'public.fotos_perfil', 'update'),
      'delete', has_table_privilege('service_role', 'public.fotos_perfil', 'delete')),
  'check_ruta',          (select pg_get_constraintdef(k.oid) from pg_constraint k
                           where k.conrelid = 'public.fotos_perfil'::regclass and k.conname = 'fotos_perfil_ruta_formato'),
  'fk_a_auth_users',     (select pg_get_constraintdef(k.oid) from pg_constraint k
                           where k.conrelid = 'public.fotos_perfil'::regclass and k.contype = 'f'),
  'filas',               (select count(*) from public.fotos_perfil),
  'todo_ok',
      to_regclass('public.fotos_perfil') is not null
  and (select c.relrowsecurity from pg_class c where c.oid = 'public.fotos_perfil'::regclass)
  and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = 'fotos_perfil')
  and not has_table_privilege('anon', 'public.fotos_perfil', 'select, insert, update, delete')
  and not has_table_privilege('authenticated', 'public.fotos_perfil', 'select')
  and not has_table_privilege('authenticated', 'public.fotos_perfil', 'insert')
  and not has_table_privilege('authenticated', 'public.fotos_perfil', 'update')
  and not has_table_privilege('authenticated', 'public.fotos_perfil', 'delete')
  and has_table_privilege('service_role', 'public.fotos_perfil', 'select')
  and has_table_privilege('service_role', 'public.fotos_perfil', 'insert')
  and has_table_privilege('service_role', 'public.fotos_perfil', 'update')
  and has_table_privilege('service_role', 'public.fotos_perfil', 'delete')
  and exists (select 1 from pg_constraint k
               where k.conrelid = 'public.fotos_perfil'::regclass and k.conname = 'fotos_perfil_ruta_formato'
                 and pg_get_constraintdef(k.oid) like '%split_part%')
  and exists (select 1 from pg_constraint k
               where k.conrelid = 'public.fotos_perfil'::regclass and k.contype = 'f'
                 and pg_get_constraintdef(k.oid) like '%auth.users%' and pg_get_constraintdef(k.oid) like '%CASCADE%')
) as verificacion_a;
