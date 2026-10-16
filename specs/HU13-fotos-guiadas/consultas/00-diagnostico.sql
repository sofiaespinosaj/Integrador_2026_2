-- HU13 · Consulta de SOLO LECTURA. Devuelve un único JSON, sin datos personales ni nombres de archivos.
-- Ejecutar en el SQL Editor de Supabase y pegar el resultado completo.
select jsonb_pretty(jsonb_build_object(
  -- 1. Buckets de Storage: configuración, no contenido.
  'buckets', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id, 'public', b.public,
      'file_size_limit', b.file_size_limit,
      'allowed_mime_types', b.allowed_mime_types) order by b.id), '[]'::jsonb)
    from storage.buckets b),

  -- 2. Políticas sobre storage.objects: nombre, comando, roles (sin rutas de archivos).
  'politicas_storage_objects', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'nombre', p.policyname, 'comando', p.cmd, 'roles', p.roles,
      'permisiva', p.permissive) order by p.policyname), '[]'::jsonb)
    from pg_policies p where p.schemaname = 'storage' and p.tablename = 'objects'),

  -- 3. Tablas públicas cuyo nombre sugiere fotos, inspecciones o evidencias.
  'tablas_relacionadas', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'tabla', t.table_name,
      'columnas', (select jsonb_agg(jsonb_build_object('c', c.column_name, 't', c.data_type, 'null', c.is_nullable)
                                    order by c.ordinal_position)
                   from information_schema.columns c
                   where c.table_schema = 'public' and c.table_name = t.table_name)) order by t.table_name), '[]'::jsonb)
    from information_schema.tables t
    where t.table_schema = 'public'
      and t.table_name ~* '(foto|inspecc|evidenc|imagen|reporte|dano|daño)'),

  -- 4. Matriz: filas con inspeccion_inicial como origen o destino.
  'transiciones_inspeccion', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'origen', te.origen, 'destino', te.destino, 'rol', te.rol) order by te.origen, te.destino, te.rol), '[]'::jsonb)
    from transiciones_estado te
    where te.origen = 'inspeccion_inicial' or te.destino = 'inspeccion_inicial'),

  -- 5. Enum estado_servicio.
  'enum_estado_servicio', (
    select jsonb_agg(e.enumlabel order by e.enumsortorder)
    from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'estado_servicio'),

  -- 6. Funciones a reutilizar o rodear: privilegios y md5 normalizado (sin \r).
  'funciones', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'nombre', p.proname,
      'security_definer', p.prosecdef,
      'search_path', p.proconfig,
      'md5_sin_cr', md5(replace(p.prosrc, E'\r', '')),
      'execute_authenticated', has_function_privilege('authenticated', p.oid, 'execute'),
      'execute_anon', has_function_privilege('anon', p.oid, 'execute'),
      'execute_public', exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                                where a.grantee = 0 and a.privilege_type = 'EXECUTE')) order by p.proname), '[]'::jsonb)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and (p.proname in ('cambiar_estado_servicio', 'es_usuario_app')
           or p.proname in ('cancelar_servicio_cliente','cancelacion_evaluar','proteger_monto_cobro'))),

  -- 7. Conteos de servicios por estado.
  'servicios_por_estado', (
    select coalesce(jsonb_object_agg(s.estado::text, s.n), '{}'::jsonb)
    from (select estado, count(*) n from servicios group by estado) s),

  -- 8. ¿Están ejecutadas las migraciones de HU29 y HU08? (por objetos, no por datos)
  'objetos_hu29_hu08', jsonb_build_object(
    'tabla_parametros_hu29', to_regclass('public.parametros_cancelacion') is not null,
    'funcion_cancelar', exists (select 1 from pg_proc where proname = 'cancelar_servicio_cliente'),
    'funcion_conductores_cercanos', exists (select 1 from pg_proc where proname = 'conductores_cercanos'))
)) as resultado;
