-- HU33 · Verificación DESPUÉS de la migración 1 · SOLO LECTURA (una sentencia, un JSON, solo catálogo).
-- Esperado: ambas tablas con RLS activo; estado_cuenta sin políticas; solicitudes_eliminacion con
-- solicitudes_admin_lee (select); las 13 funciones con security_definer = true, search_path fijo y
-- execute SOLO para service_role (anon y authenticated en false).
select jsonb_build_object(
  'tablas',
    (select coalesce(jsonb_agg(jsonb_build_object(
        'tabla', c.relname, 'rls_activo', c.relrowsecurity,
        'anon_select',          has_table_privilege('anon', c.oid, 'select'),
        'authenticated_select', has_table_privilege('authenticated', c.oid, 'select'),
        'authenticated_insert', has_table_privilege('authenticated', c.oid, 'insert'),
        'authenticated_update', has_table_privilege('authenticated', c.oid, 'update'),
        'authenticated_delete', has_table_privilege('authenticated', c.oid, 'delete'),
        'service_role_all',     has_table_privilege('service_role', c.oid, 'select,insert,update,delete')
      ) order by c.relname), '[]'::jsonb)
       from pg_class c
      where c.relnamespace = 'public'::regnamespace
        and c.relname in ('estado_cuenta', 'solicitudes_eliminacion')),
  'politicas',
    (select coalesce(jsonb_agg(jsonb_build_object(
        'tabla', p.tablename, 'politica', p.policyname, 'cmd', p.cmd, 'roles', p.roles, 'using', p.qual
      ) order by p.tablename, p.policyname), '[]'::jsonb)
       from pg_policies p
      where p.schemaname = 'public' and p.tablename in ('estado_cuenta', 'solicitudes_eliminacion')),
  'funciones',
    (select coalesce(jsonb_agg(jsonb_build_object(
        'funcion', p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
        'security_definer', p.prosecdef,
        'config', p.proconfig,
        'anon', has_function_privilege('anon', p.oid, 'execute'),
        'authenticated', has_function_privilege('authenticated', p.oid, 'execute'),
        'service_role', has_function_privilege('service_role', p.oid, 'execute')
      ) order by p.proname), '[]'::jsonb)
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.proname in ('bloqueo_cuenta', 'fk_que_bloquean_auth', 'sesiones_didit_de',
                          'registrar_sesiones_didit', 'confirmar_sesion_didit', 'fallo_didit',
                          'iniciar_eliminacion', 'anonimizar_cuenta', 'cerrar_eliminacion',
                          'purgar_cuentas_eliminadas', 'revocar_biometria',
                          'registrar_reaceptacion', 'reactivar_cuenta')),
  'fk_que_bloquean_auth_hoy', public.fk_que_bloquean_auth(),
  'secuencia_placas_existe', (select exists (select 1 from pg_class where relname = 'seq_placa_anonima'
                                              and relnamespace = 'public'::regnamespace))
) as verificacion_hu33_1;
