-- ============================================================
-- HU09 · Fase 0 · SOLO LECTURA (una sentencia, un JSON)
--
-- Qué hace: lee definiciones del catálogo de Postgres (enum, columnas, funciones, triggers,
-- políticas RLS, publicación de Realtime, llaves foráneas) y CONTEOS agregados de
-- servicios e historial_estados. NO devuelve filas de personas, ni ids, ni direcciones,
-- ni nombres de archivos. NO escribe nada.
-- Cómo usarla: pegar completa en el SQL Editor de Supabase y copiar la única celda
-- (columna diagnostico_hu09) de vuelta a Claude Code.
-- ============================================================
select jsonb_build_object(
  'enum_estado_servicio',
    (select coalesce(jsonb_agg(e.enumlabel order by e.enumsortorder), '[]'::jsonb)
       from pg_enum e where e.enumtypid = 'public.estado_servicio'::regtype),

  'columnas',
    (select coalesce(jsonb_object_agg(t.tabla, t.cols), '{}'::jsonb) from (
       select c.table_name as tabla,
              jsonb_agg(jsonb_build_object(
                'columna', c.column_name, 'tipo', c.udt_name,
                'nullable', c.is_nullable, 'default', c.column_default
              ) order by c.ordinal_position) as cols
         from information_schema.columns c
        where c.table_schema = 'public' and c.table_name in ('servicios', 'historial_estados')
        group by c.table_name) t),

  'funciones',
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
        and p.proname in ('registrar_cambio_estado', 'proteger_campos_servicio', 'cancelar_servicio',
                          'es_participante', 'es_admin', 'es_usuario_app', 'es_cliente_de', 'mi_cliente_id')),

  'triggers_servicios_e_historial',
    (select coalesce(jsonb_agg(jsonb_build_object(
              'tabla', c.relname, 'trigger', t.tgname, 'habilitado', t.tgenabled,
              'definicion', pg_get_triggerdef(t.oid)
            ) order by c.relname, t.tgname), '[]'::jsonb)
       from pg_trigger t join pg_class c on c.oid = t.tgrelid
      where not t.tgisinternal and c.relnamespace = 'public'::regnamespace
        and c.relname in ('servicios', 'historial_estados')),

  'politicas_rls',
    (select coalesce(jsonb_agg(jsonb_build_object(
              'tabla', p.tablename, 'politica', p.policyname, 'comando', p.cmd,
              'roles', p.roles, 'using', p.qual, 'with_check', p.with_check
            ) order by p.tablename, p.policyname), '[]'::jsonb)
       from pg_policies p
      where p.schemaname = 'public' and p.tablename in ('servicios', 'historial_estados')),

  'rls_activo',
    (select coalesce(jsonb_object_agg(c.relname, c.relrowsecurity), '{}'::jsonb)
       from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relname in ('servicios', 'historial_estados')),

  'privilegios_authenticated_sobre_historial',
    (select coalesce(jsonb_agg(privilegio order by privilegio), '[]'::jsonb)
       from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) as privilegio
      where has_table_privilege('authenticated', 'public.historial_estados', privilegio)),

  'realtime',
    jsonb_build_object(
      'publicacion_existe', exists (select 1 from pg_publication where pubname = 'supabase_realtime'),
      'tablas_publicadas',
        (select coalesce(jsonb_agg(pt.schemaname || '.' || pt.tablename order by pt.tablename), '[]'::jsonb)
           from pg_publication_tables pt where pt.pubname = 'supabase_realtime'),
      'replica_identity',
        (select coalesce(jsonb_object_agg(c.relname, c.relreplident), '{}'::jsonb)
           from pg_class c
          where c.relnamespace = 'public'::regnamespace and c.relname in ('servicios', 'historial_estados'))
    ),

  'llaves_foraneas_historial',
    (select coalesce(jsonb_agg(jsonb_build_object(
              'nombre', k.conname, 'definicion', pg_get_constraintdef(k.oid)
            ) order by k.conname), '[]'::jsonb)
       from pg_constraint k
      where k.conrelid = 'public.historial_estados'::regclass and k.contype in ('f', 'c', 'u')),

  'conteos',
    jsonb_build_object(
      'servicios_por_estado',
        (select coalesce(jsonb_object_agg(estado, n), '{}'::jsonb)
           from (select estado::text, count(*) n from public.servicios group by estado) x),
      'historial_por_estado',
        (select coalesce(jsonb_object_agg(estado, n), '{}'::jsonb)
           from (select estado::text, count(*) n from public.historial_estados group by estado) x),
      'historial_total', (select count(*) from public.historial_estados),
      'filas_duplicadas_consecutivas',
        (select count(*) from (
           select estado, lag(estado) over (partition by servicio_id order by created_at, id) as previo
             from public.historial_estados) d
          where d.estado = d.previo),
      'historial_con_mismo_created_at_en_un_servicio',
        (select count(*) from (
           select 1 from public.historial_estados group by servicio_id, created_at having count(*) > 1) d),
      'historial_con_cambiado_por_nulo', (select count(*) from public.historial_estados where cambiado_por is null),
      'servicios_sin_historial',
        (select count(*) from public.servicios s
          where not exists (select 1 from public.historial_estados h where h.servicio_id = s.id)),
      'servicios_sin_fila_inicial_solicitado',
        (select count(*) from public.servicios s
          where not exists (select 1 from public.historial_estados h
                             where h.servicio_id = s.id and h.estado = 'solicitado')),
      'servicios_con_estado_distinto_del_ultimo_historial',
        (select count(*) from public.servicios s
          where s.estado is distinct from (
            select h.estado from public.historial_estados h
             where h.servicio_id = s.id order by h.created_at desc, h.id desc limit 1)
            and exists (select 1 from public.historial_estados h where h.servicio_id = s.id))
    )
) as diagnostico_hu09;
