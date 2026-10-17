-- HU15 · Consulta de SOLO LECTURA. Devuelve un único JSON, sin datos personales ni rutas de archivos.
-- Ejecutar en el SQL Editor de Supabase y pegar el resultado completo.
select jsonb_pretty(jsonb_build_object(
  -- 1. Columnas de las tablas de HU13 (estructura, no contenido).
  'columnas_hu13', (
    select coalesce(jsonb_object_agg(t.table_name, t.cols), '{}'::jsonb) from (
      select c.table_name::text as table_name,
             jsonb_agg(jsonb_build_object('c', c.column_name::text, 't', c.data_type::text, 'null', c.is_nullable::text)
                       order by c.ordinal_position) as cols
        from information_schema.columns c
       where c.table_schema = 'public' and c.table_name in ('inspecciones', 'inspeccion_fotos')
       group by c.table_name) t),

  -- 2. Funciones: SECURITY DEFINER, search_path, md5 del cuerpo SIN \r y quién puede ejecutarlas.
  'funciones', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'nombre', p.proname::text,
      'security_definer', p.prosecdef,
      'config', p.proconfig::text,
      'md5', md5(replace(p.prosrc, E'\r', '')),
      'service_role', has_function_privilege('service_role', p.oid, 'EXECUTE'),
      'authenticated', has_function_privilege('authenticated', p.oid, 'EXECUTE'),
      'anon', has_function_privilege('anon', p.oid, 'EXECUTE')) order by p.proname::text), '[]'::jsonb)
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and (p.proname::text in ('cambiar_estado_servicio', 'es_conductor_de', 'es_admin', 'es_usuario_app')
           or p.proname::text like 'hu13\_%')),

  -- 3. Matriz de transiciones alrededor de inspeccion_inicial y en_camino_lavadero.
  'transiciones', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'origen', t.origen::text, 'destino', t.destino::text, 'rol', t.rol::text, 'motivo', t.requiere_motivo)
      order by t.origen::text, t.destino::text, t.rol::text), '[]'::jsonb)
    from public.transiciones_estado t
    where t.origen::text in ('inspeccion_inicial', 'en_camino_lavadero')
       or t.destino::text in ('inspeccion_inicial', 'en_camino_lavadero')),

  -- 4. Políticas actuales de las tablas de HU13 (¿ya aplicada la migración C?).
  'politicas_hu13', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'tabla', p.tablename::text, 'nombre', p.policyname::text, 'comando', p.cmd::text, 'roles', p.roles::text)
      order by p.tablename::text, p.policyname::text), '[]'::jsonb)
    from pg_policies p
    where p.schemaname = 'public' and p.tablename in ('inspecciones', 'inspeccion_fotos')),

  -- 5. Privilegios de la app sobre esas tablas.
  'privilegios_hu13', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'tabla', g.table_name::text, 'rol', g.grantee::text, 'privilegio', g.privilege_type::text)
      order by g.table_name::text, g.grantee::text, g.privilege_type::text), '[]'::jsonb)
    from information_schema.role_table_grants g
    where g.table_schema = 'public' and g.table_name in ('inspecciones', 'inspeccion_fotos')
      and g.grantee in ('anon', 'authenticated', 'service_role')),

  -- 6. Tablas que sugieren notificaciones, reportes, daños o IA (solo nombres y columnas).
  'tablas_relacionadas', (
    select coalesce(jsonb_agg(t.table_name::text order by t.table_name::text), '[]'::jsonb)
    from information_schema.tables t
    where t.table_schema = 'public'
      and t.table_name ~* '(notific|reporte|dano|daño|hallazgo|recordatorio|mensaje|ia_|parametro)'),

  -- 7. Conteos de inspecciones por tipo y estado (sin ids).
  'conteo_inspecciones', (
    select coalesce(jsonb_agg(jsonb_build_object('tipo', x.tipo, 'estado', x.estado, 'n', x.n)), '[]'::jsonb)
    from (select i.tipo::text as tipo, i.estado::text as estado, count(*) as n
            from public.inspecciones i group by 1, 2) x),

  -- 8. Servicios por estado (para saber cuántos hay en inspeccion_inicial).
  'servicios_por_estado', (
    select coalesce(jsonb_object_agg(x.estado, x.n), '{}'::jsonb)
    from (select s.estado::text as estado, count(*) as n from public.servicios s group by 1) x)
)) as diagnostico_hu15;
