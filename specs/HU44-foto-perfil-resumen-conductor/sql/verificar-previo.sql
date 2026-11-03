-- HU44 · T-00 · VERIFICACIÓN PREVIA   (SOLO LECTURA — NO EJECUTADA — la ejecuta Sofía)
-- Devuelve UN JSON con CONTEOS y metadatos del esquema. No lee nombres, cédulas, correos, rutas ni URLs: nada personal.
-- Pega el resultado completo en la conversación. No escribe nada, no crea nada.
-- Responde: (1) si foto_perfil_url tiene datos; (2) tipo y valores reales de conductores.estado_verificacion; (3) permisos y RLS de
-- clientes/conductores; (4) buckets y políticas de Storage; (5) columnas de fecha de aprobación; (6) señal de «cuenta eliminada»;
-- (7) fuentes y resultados de verificaciones_conductor; y (8) que fotos_perfil y perfiles-fotos NO existan todavía.
select jsonb_pretty(jsonb_build_object(

  -- (1) foto_perfil_url: cuántas filas la tienen y cuántas parecen enlaces (http...). Solo números.
  'foto_perfil_url', jsonb_build_object(
    'clientes_total',           (select count(*) from public.clientes),
    'clientes_con_valor',       (select count(*) from public.clientes    where foto_perfil_url is not null and foto_perfil_url <> ''),
    'clientes_que_son_http',    (select count(*) from public.clientes    where foto_perfil_url ilike 'http%'),
    'conductores_total',        (select count(*) from public.conductores),
    'conductores_con_valor',    (select count(*) from public.conductores where foto_perfil_url is not null and foto_perfil_url <> ''),
    'conductores_que_son_http', (select count(*) from public.conductores where foto_perfil_url ilike 'http%')
  ),

  -- (2) tipo real de conductores.estado_verificacion y conteo por valor
  'estado_verificacion', jsonb_build_object(
    'tipo', (select jsonb_build_object('data_type', c.data_type, 'udt_name', c.udt_name, 'longitud', c.character_maximum_length)
               from information_schema.columns c
              where c.table_schema = 'public' and c.table_name = 'conductores' and c.column_name = 'estado_verificacion'),
    'valores_del_enum', (select coalesce(jsonb_agg(e.enumlabel order by e.enumsortorder), '[]'::jsonb)
               from pg_type t join pg_enum e on e.enumtypid = t.oid
              where t.oid = (select a.atttypid from pg_attribute a
                              where a.attrelid = 'public.conductores'::regclass and a.attname = 'estado_verificacion')),
    'conteo_por_valor', (select coalesce(jsonb_object_agg(coalesce(v, '(nulo)'), n), '{}'::jsonb)
               from (select estado_verificacion::text as v, count(*) as n from public.conductores group by 1) t)
  ),

  -- (3) RLS y permisos de clientes / conductores
  'rls_y_permisos', jsonb_build_object(
    'rls_activa', (select jsonb_object_agg(c.relname, c.relrowsecurity)
                     from pg_class c join pg_namespace n on n.oid = c.relnamespace
                    where n.nspname = 'public' and c.relname in ('clientes', 'conductores')),
    'politicas', (select coalesce(jsonb_agg(jsonb_build_object('tabla', p.tablename, 'nombre', p.policyname, 'cmd', p.cmd,
                                                                'roles', p.roles) order by p.tablename, p.policyname), '[]'::jsonb)
                    from pg_policies p where p.schemaname = 'public' and p.tablename in ('clientes', 'conductores')),
    'authenticated_puede_update_tabla', jsonb_build_object(
        'clientes',    has_table_privilege('authenticated', 'public.clientes',    'update'),
        'conductores', has_table_privilege('authenticated', 'public.conductores', 'update')),
    'authenticated_puede_update_foto_perfil_url', jsonb_build_object(
        'clientes',    has_column_privilege('authenticated', 'public.clientes',    'foto_perfil_url', 'update'),
        'conductores', has_column_privilege('authenticated', 'public.conductores', 'foto_perfil_url', 'update')),
    'authenticated_puede_select_foto_perfil_url', jsonb_build_object(
        'clientes',    has_column_privilege('authenticated', 'public.clientes',    'foto_perfil_url', 'select'),
        'conductores', has_column_privilege('authenticated', 'public.conductores', 'foto_perfil_url', 'select'))
  ),

  -- (4) buckets y políticas de storage.objects (nombres de política y roles; no son datos personales)
  'storage', jsonb_build_object(
    'buckets', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public, 'limite_bytes', b.file_size_limit,
                                                              'mimes', b.allowed_mime_types) order by b.id), '[]'::jsonb)
                  from storage.buckets b),
    'politicas_storage_objects', (select coalesce(jsonb_agg(jsonb_build_object(
                                     'nombre', p.policyname, 'cmd', p.cmd, 'roles', p.roles,
                                     'limitada_a_un_bucket', (coalesce(p.qual, '') || coalesce(p.with_check, '')) like '%bucket_id%')
                                   order by p.policyname), '[]'::jsonb)
                  from pg_policies p where p.schemaname = 'storage' and p.tablename = 'objects')
  ),

  -- (5) columnas cuyo nombre sugiere fecha de aprobación / verificación
  'columnas_de_fecha_de_aprobacion', (
    select coalesce(jsonb_agg(jsonb_build_object('tabla', c.table_name, 'columna', c.column_name, 'tipo', c.data_type)
                              order by c.table_name, c.column_name), '[]'::jsonb)
      from information_schema.columns c
     where c.table_schema = 'public' and c.table_name in ('conductores', 'verificaciones_conductor', 'licencias_conduccion')
       and (c.column_name ~* '(aprob|verific|revis)' and c.data_type like 'timestamp%')
  ),

  -- (6) señal de «cuenta eliminada»: solo conteos
  'cuenta_eliminada', jsonb_build_object(
    'conductores_nombre_cuenta_eliminada', (select count(*) from public.conductores where nombre = 'Cuenta' and apellido = 'eliminada'),
    'conductores_rostro_false',            (select count(*) from public.conductores where rostro_verificado = false),
    'conductores_ambas_senales',           (select count(*) from public.conductores
                                              where nombre = 'Cuenta' and apellido = 'eliminada' and rostro_verificado = false),
    'conductores_eliminados_por_estado',   (select coalesce(jsonb_object_agg(coalesce(v, '(nulo)'), n), '{}'::jsonb)
                                              from (select estado_verificacion::text as v, count(*) as n from public.conductores
                                                     where nombre = 'Cuenta' and apellido = 'eliminada' group by 1) t),
    'clientes_nombre_cuenta_eliminada',    (select count(*) from public.clientes where nombre = 'Cuenta' and apellido = 'eliminada')
  ),

  -- (7) verificaciones_conductor: valores reales de fuente y resultado (insumo de D-14). Si la tabla no existiera, esta consulta falla: avísame.
  'verificaciones_conductor', jsonb_build_object(
    'filas',           (select count(*) from public.verificaciones_conductor),
    'por_fuente_y_resultado', (select coalesce(jsonb_agg(jsonb_build_object('fuente', f, 'resultado', r, 'n', n) order by f, r), '[]'::jsonb)
                                 from (select fuente::text as f, resultado::text as r, count(*) as n
                                         from public.verificaciones_conductor group by 1, 2) t)
  ),

  -- (8) lo que HU44 va a crear no debe existir todavía
  'hu44_aun_no_existe', jsonb_build_object(
    'tabla_fotos_perfil',  to_regclass('public.fotos_perfil') is null,
    'bucket_perfiles_fotos', not exists (select 1 from storage.buckets b where b.id = 'perfiles-fotos')
  )

)) as verificacion_previa_hu44;
