-- HU29 · C0 · Diagnóstico de solo lectura (Fase 0). No escribe nada. Devuelve un único JSON.
-- Sin datos personales: solo definiciones, nombres de columnas/tablas/políticas, md5 y conteos.
-- md5 de funciones calculado SIN \r: md5(replace(prosrc, E'\r', '')).
with fn as (
  select p.oid, p.proname, pg_get_function_identity_arguments(p.oid) as args, p.prosecdef, p.provolatile,
         p.proconfig, pg_get_userbyid(p.proowner) as dueno, md5(replace(p.prosrc, E'\r', '')) as md5_sin_cr
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('cancelar_servicio', 'proteger_campos_servicio', 'proteger_alta_servicio',
                       'registrar_cambio_estado', 'cambiar_estado_servicio', 'fijar_precio_servicio',
                       'es_cliente_de', 'es_admin', 'es_usuario_app', 'es_conductor_de')
)
select jsonb_build_object(
  'ahora_servidor', now(),
  'zona_horaria_sesion', current_setting('TimeZone'),

  'funciones', (select jsonb_agg(jsonb_build_object(
      'nombre', proname, 'args', args, 'security_definer', prosecdef, 'volatilidad', provolatile,
      'config', proconfig, 'dueno', dueno, 'md5_sin_cr', md5_sin_cr,
      'execute', jsonb_build_object(
        'public',        has_function_privilege('public', oid, 'EXECUTE'),
        'anon',          has_function_privilege('anon', oid, 'EXECUTE'),
        'authenticated', has_function_privilege('authenticated', oid, 'EXECUTE'),
        'service_role',  has_function_privilege('service_role', oid, 'EXECUTE')))
      order by proname, args) from fn),

  'def_cancelar_servicio',
    (select replace(pg_get_functiondef(p.oid), E'\r', '') from fn p where p.proname = 'cancelar_servicio'),
  'def_proteger_campos_servicio',
    (select replace(pg_get_functiondef(p.oid), E'\r', '') from fn p where p.proname = 'proteger_campos_servicio'),

  'funciones_que_mencionan_cancelacion_o_cobro', (select jsonb_agg(p.proname order by p.proname)
      from pg_proc p where p.pronamespace = 'public'::regnamespace
       and (p.prosrc ilike '%cobro_desplazamiento%' or p.prosrc ilike '%cancelado%' or p.prosrc ilike '%desplazamiento%')),

  'columnas_servicios', (select jsonb_agg(jsonb_build_object('col', c.column_name, 'tipo', c.data_type, 'udt', c.udt_name,
      'nulable', c.is_nullable, 'default', c.column_default) order by c.ordinal_position)
      from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'servicios'),
  'restricciones_servicios', (select jsonb_agg(jsonb_build_object('nombre', k.conname, 'tipo', k.contype,
      'def', pg_get_constraintdef(k.oid)) order by k.conname)
      from pg_constraint k where k.conrelid = 'public.servicios'::regclass),
  'triggers_servicios', (select jsonb_agg(jsonb_build_object('nombre', t.tgname, 'funcion', p.proname,
      'habilitado', t.tgenabled, 'def', pg_get_triggerdef(t.oid)) order by t.tgname)
      from pg_trigger t join pg_proc p on p.oid = t.tgfoid
     where t.tgrelid = 'public.servicios'::regclass and not t.tgisinternal),

  'enum_estado_servicio', to_jsonb(enum_range(null::estado_servicio)),
  'enums_de_columnas', (select jsonb_object_agg(c.table_name || '.' || c.column_name,
      (select jsonb_agg(e.enumlabel order by e.enumsortorder) from pg_enum e join pg_type t on t.oid = e.enumtypid
        where t.typname = c.udt_name))
      from information_schema.columns c
     where c.table_schema = 'public' and c.data_type = 'USER-DEFINED'
       and c.table_name in ('servicios', 'pagos', 'conductores', 'historial_estados')),

  'columnas_pagos', (select jsonb_agg(jsonb_build_object('col', c.column_name, 'tipo', c.data_type, 'udt', c.udt_name,
      'nulable', c.is_nullable, 'default', c.column_default) order by c.ordinal_position)
      from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'pagos'),
  'restricciones_pagos', (select jsonb_agg(jsonb_build_object('nombre', k.conname, 'tipo', k.contype,
      'def', pg_get_constraintdef(k.oid)) order by k.conname)
      from pg_constraint k where k.conrelid = 'public.pagos'::regclass),
  'columnas_tipos_lavado', (select jsonb_agg(c.column_name || ':' || c.data_type order by c.ordinal_position)
      from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'tipos_lavado'),
  'columnas_candidatas_tarifa_o_plazo', (select jsonb_agg(c.table_name || '.' || c.column_name || ':' || c.data_type
      order by c.table_name, c.column_name)
      from information_schema.columns c where c.table_schema = 'public'
       and (c.column_name ilike '%tarifa%' or c.column_name ilike '%desplaz%' or c.column_name ilike '%cobro%'
         or c.column_name ilike '%penal%' or c.column_name ilike '%umbral%' or c.column_name ilike '%plazo%')),
  'tablas_publicas', (select jsonb_agg(t.table_name order by t.table_name)
      from information_schema.tables t where t.table_schema = 'public' and t.table_type = 'BASE TABLE'),

  'politicas', (select jsonb_agg(jsonb_build_object('tabla', p.tablename, 'nombre', p.policyname, 'cmd', p.cmd,
      'roles', p.roles, 'using', p.qual, 'check', p.with_check) order by p.tablename, p.policyname)
      from pg_policies p where p.schemaname = 'public' and p.tablename in ('servicios', 'pagos', 'historial_estados')),
  'transiciones_a_cancelado', (select jsonb_agg(jsonb_build_object('origen', t.origen, 'rol', t.rol,
      'requiere_motivo', t.requiere_motivo) order by t.origen, t.rol)
      from transiciones_estado t where t.destino = 'cancelado'),
  'realtime_tablas', (select jsonb_agg(p.tablename order by p.tablename)
      from pg_publication_tables p where p.pubname = 'supabase_realtime'),

  'conteos', jsonb_build_object(
    'servicios_por_estado', (select jsonb_object_agg(x.estado, x.n) from
        (select s.estado::text as estado, count(*) as n from servicios s group by 1) x),
    'servicios_con_conductor_por_estado', (select jsonb_object_agg(x.estado, x.n) from
        (select s.estado::text as estado, count(*) as n from servicios s where s.conductor_id is not null group by 1) x),
    'cancelados_con_cobro', (select count(*) from servicios s
        where s.estado = 'cancelado' and s.cobro_desplazamiento is not null and s.cobro_desplazamiento::text not in ('false', '0')),
    'cancelados_sin_cobro', (select count(*) from servicios s
        where s.estado = 'cancelado' and (s.cobro_desplazamiento is null or s.cobro_desplazamiento::text in ('false', '0'))),
    'cancelados_sin_cancelado_at', (select count(*) from servicios s where s.estado = 'cancelado' and s.cancelado_at is null),
    'cobro_desplazamiento_marcado_total', (select count(*) from servicios s
        where s.cobro_desplazamiento is not null and s.cobro_desplazamiento::text not in ('false', '0')),
    'activos_cancelables_por_ventana', (select jsonb_object_agg(x.ventana, x.n) from
        (select case when s.fecha_hora_recogida - now() >= interval '2 hours' then 'mas_de_2h'
                     when s.fecha_hora_recogida >= now() then 'menos_de_2h'
                     else 'hora_vencida' end as ventana, count(*) as n
           from servicios s where s.estado in ('solicitado', 'conductor_asignado', 'en_camino_recogida') group by 1) x),
    'pagos_por_concepto_y_estado', (select jsonb_object_agg(x.k, x.n) from
        (select p.concepto::text || '/' || p.estado::text as k, count(*) as n from pagos p group by 1) x),
    'conductores_por_disponibilidad', (select jsonb_object_agg(x.k, x.n) from
        (select c.estado_disponibilidad::text as k, count(*) as n from conductores c group by 1) x),
    'historial_cancelado_por_rol', (select jsonb_object_agg(x.k, x.n) from
        (select coalesce(h.rol, '(nulo)') as k, count(*) as n from historial_estados h where h.estado = 'cancelado' group by 1) x)
  )
) as diagnostico_hu29;
