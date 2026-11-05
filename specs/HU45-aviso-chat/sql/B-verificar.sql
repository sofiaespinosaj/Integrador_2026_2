-- ============================================================
-- HU45 · B-verificar.sql — SOLO LECTURA (no modifica nada)
-- Lo ejecuta Sofía en el SQL Editor ANTES de la migración B (T-02) y
-- otra vez DESPUÉS (T-09). Pega el resultado: definiciones y conteos,
-- nunca el contenido de los mensajes.
-- ============================================================

-- 1. Políticas RLS de mensajes (ANTES: debe existir participantes_envian_mensajes_activos con cmd INSERT;
--    DESPUÉS: no debe existir ninguna política INSERT)
select policyname, cmd, roles, qual as using_expr, with_check
from pg_policies
where schemaname = 'public' and tablename = 'mensajes'
order by policyname;

-- 2. RLS activa y privilegios directos sobre la tabla
select relname, relrowsecurity as rls_activa, relforcerowsecurity as rls_forzada
from pg_class
where oid = 'public.mensajes'::regclass;

select grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and table_name = 'mensajes' and grantee in ('anon', 'authenticated')
order by grantee, privilege_type;

-- 3. Triggers de mensajes (debe seguir existiendo trg_sanitizar_mensaje_telefono)
select tgname, tgenabled
from pg_trigger
where tgrelid = 'public.mensajes'::regclass and not tgisinternal
order by tgname;

-- 4. ¿mensajes sigue en la publicación de Realtime? (se espera 1 fila)
select pubname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mensajes';

-- 5. Volumen existente (para Q-06; solo conteos)
select count(*) as mensajes,
       count(distinct servicio_id) as servicios_con_mensajes,
       count(distinct remitente_id) as remitentes_distintos
from public.mensajes;
