-- ============================================================
-- HU45 · B-verificar.sql — SOLO LECTURA (no modifica nada)
-- Lo ejecuta Sofía en el SQL Editor ANTES de la migración B (T-02) y
-- otra vez DESPUÉS (T-09). Devuelve UNA sola fila JSON (el editor solo muestra
-- el último resultado): pega esa fila completa. Definiciones y conteos; nunca
-- el contenido de los mensajes.
-- ============================================================
select jsonb_pretty(jsonb_build_object(
  -- 1. Políticas RLS (ANTES (2026-11-05): dos políticas INSERT, participantes_envian_mensajes_activos y participantes_escriben_si_servicio_activo;
  --    DESPUÉS: ninguna política INSERT)
  'politicas', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'nombre', policyname, 'cmd', cmd, 'roles', roles::text[],
             'using', qual, 'with_check', with_check) order by policyname), '[]'::jsonb)
    from pg_policies where schemaname = 'public' and tablename = 'mensajes'),
  -- 2. RLS activa y privilegios directos
  'rls', (
    select jsonb_build_object('activa', relrowsecurity, 'forzada', relforcerowsecurity)
    from pg_class where oid = 'public.mensajes'::regclass),
  'privilegios', (
    select coalesce(jsonb_agg(jsonb_build_object('rol', grantee, 'privilegio', privilege_type)
             order by grantee, privilege_type), '[]'::jsonb)
    from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'mensajes' and grantee in ('anon', 'authenticated')),
  -- 3. Triggers (debe seguir existiendo trg_sanitizar_mensaje_telefono)
  'triggers', (
    select coalesce(jsonb_agg(jsonb_build_object('nombre', tgname, 'habilitado', tgenabled) order by tgname), '[]'::jsonb)
    from pg_trigger where tgrelid = 'public.mensajes'::regclass and not tgisinternal),
  -- 4. Publicación de Realtime (se espera true)
  'en_realtime', exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mensajes'),
  -- 5. Volumen existente (Q-06; solo conteos)
  'volumen', (
    select jsonb_build_object('mensajes', count(*), 'servicios', count(distinct servicio_id),
                              'remitentes', count(distinct remitente_id))
    from public.mensajes)
)) as resultado;
