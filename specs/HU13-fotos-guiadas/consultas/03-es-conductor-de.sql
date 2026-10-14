-- HU13 · Consulta de SOLO LECTURA (4/4). Un único JSON, sin datos personales ni contenido de filas.
-- Objetivo: saber si es_conductor_de(servicio_id) sirve para las dos políticas del conductor de la migración C
-- (en vez del JOIN servicios → conductores). Las políticas actuales también usan es_participante(servicio_id).
-- Trae el código de las funciones (código, no datos), su modo de seguridad, sus privilegios y su dependencia de auth.uid().
-- Ejecutar en el SQL Editor y pegar el resultado completo ANTES de ejecutar la migración C.
select jsonb_pretty(jsonb_build_object(
  'funciones', (
    select coalesce(jsonb_agg(jsonb_build_object(
        'nombre', p.proname,
        'argumentos', pg_get_function_identity_arguments(p.oid),
        'devuelve', format_type(p.prorettype, null),
        'security_definer', p.prosecdef,
        'search_path', p.proconfig,
        'volatilidad', p.provolatile,
        'md5_sin_cr', md5(replace(p.prosrc, E'\r', '')),
        'usa_auth_uid', p.prosrc ilike '%auth.uid()%',
        'execute_authenticated', has_function_privilege('authenticated', p.oid, 'execute'),
        'execute_anon', has_function_privilege('anon', p.oid, 'execute'),
        'definicion', pg_get_functiondef(p.oid)) order by p.proname), '[]'::jsonb)
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('es_conductor_de', 'es_participante', 'es_cliente_de', 'es_admin')),
  -- ¿Quién ve las filas que consultan estas funciones? (si no es SECURITY DEFINER, depende del RLS de estas tablas)
  'politicas_select_servicios_conductores', (
    select coalesce(jsonb_agg(jsonb_build_object('tabla', p.tablename, 'nombre', p.policyname, 'comando', p.cmd,
        'using', p.qual) order by p.tablename, p.policyname), '[]'::jsonb)
    from pg_policies p
    where p.schemaname = 'public' and p.tablename in ('servicios', 'conductores') and p.cmd in ('SELECT', 'ALL'))
)) as resultado;
