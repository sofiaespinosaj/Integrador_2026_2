-- ============================================================
-- HU33 · Fase 0 (segunda consulta) · SOLO LECTURA (una sentencia, un JSON)
--
-- Qué hace: lee definiciones del catálogo de Postgres (funciones, funciones de
-- triggers, enums y sus columnas, permisos de ejecución). NO lee filas de personas
-- y NO escribe nada.
-- Para qué: comprobar que la función de anonimización (service_role / definer) no
-- queda bloqueada por clientes_proteger, conductores_proteger, servicios_proteger
-- ni servicios_historial, y conocer los valores de los enums de estado.
-- Cómo usarla: pegar completa en el SQL Editor de Supabase y copiar la única celda
-- (columna diagnostico_hu33_b) de vuelta a Claude Code.
-- ============================================================
select jsonb_build_object(
  'funciones_pedidas',
    (select coalesce(jsonb_agg(jsonb_build_object(
              'nombre', p.proname,
              'argumentos', pg_get_function_identity_arguments(p.oid),
              'security_definer', p.prosecdef,
              'ejecuta_anon', has_function_privilege('anon', p.oid, 'execute'),
              'ejecuta_authenticated', has_function_privilege('authenticated', p.oid, 'execute'),
              'ejecuta_service_role', has_function_privilege('service_role', p.oid, 'execute'),
              'definicion', pg_get_functiondef(p.oid)
            ) order by p.proname), '[]'::jsonb)
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.proname in ('es_usuario_app', 'es_admin', 'cancelar_servicio', 'mi_cliente_id')),

  'funciones_de_triggers_public',
    (select coalesce(jsonb_agg(jsonb_build_object(
              'nombre', p.proname,
              'security_definer', p.prosecdef,
              'definicion', left(pg_get_functiondef(p.oid), 4000)
            ) order by p.proname), '[]'::jsonb)
       from pg_proc p
      where p.oid in (select t.tgfoid
                        from pg_trigger t
                        join pg_class c on c.oid = t.tgrelid
                       where not t.tgisinternal
                         and c.relnamespace = 'public'::regnamespace)),

  'enums',
    (select coalesce(jsonb_agg(jsonb_build_object(
              'enum', t.typname,
              'valores', (select jsonb_agg(e.enumlabel order by e.enumsortorder)
                            from pg_enum e where e.enumtypid = t.oid)
            ) order by t.typname), '[]'::jsonb)
       from pg_type t
      where t.typnamespace = 'public'::regnamespace and t.typtype = 'e'),

  'columnas_que_usan_enums',
    (select coalesce(jsonb_agg(jsonb_build_object(
              'tabla', c.table_name, 'columna', c.column_name, 'enum', c.udt_name,
              'nulo', c.is_nullable, 'defecto', c.column_default
            ) order by c.table_name, c.column_name), '[]'::jsonb)
       from information_schema.columns c
      where c.table_schema = 'public' and c.data_type = 'USER-DEFINED')
) as diagnostico_hu33_b;
