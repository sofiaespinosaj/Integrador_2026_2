-- ============================================================
-- HU45 — Aviso de privacidad y términos de uso del chat
-- Migración B: cerrar la inserción directa en public.mensajes
--
-- ** NO EJECUTADA — la ejecuta Sofía. **
--
-- Por qué: el aviso se exige en la API (que escribe con la llave de servicio y aplica el aviso,
-- el límite de 30 mensajes por minuto y el filtro de teléfonos). Mientras exista una política
-- INSERT para `authenticated`, un cliente con su token puede insertar directo contra la API REST
-- de Supabase y saltarse todo eso.
--
-- Hallazgo de B-verificar.sql (2026-11-05): HAY DOS políticas INSERT para participantes:
--   · participantes_envian_mensajes_activos   (HU23, está en 20261015120000_hu23_chat_mensajes.sql)
--   · participantes_escriben_si_servicio_activo (NO está en ningún archivo del repositorio: existe
--     solo en la base, con la función servicio_activo(); deriva de la base compartida)
-- Por eso se eliminan LAS DOS; quitar solo la de HU23 no cerraría nada.
--
-- Qué NO cambia: admin_todo (ALL, solo es_admin()), las políticas de lectura, las de leido_at,
-- el trigger trg_sanitizar_mensaje_telefono y la publicación en Realtime. La API (llave de
-- servicio) no pasa por RLS. Verificado en el repositorio: nada inserta en `mensajes` con el
-- token de un usuario (probar-flujo-hu33.mjs inserta con la llave de servicio).
--
-- Seguridad de la migración: al final comprueba que no queda ninguna política con cmd = 'INSERT'
-- sobre mensajes; si queda otra, lanza excepción y la transacción deshace todo.
--
-- Verificar: specs/HU45-aviso-chat/sql/B-verificar.sql (antes y después).
-- REVERSIÓN: specs/HU45-aviso-chat/sql/B-reversa.sql.
-- ============================================================

begin;

drop policy if exists "participantes_envian_mensajes_activos" on public.mensajes;
drop policy if exists "participantes_escriben_si_servicio_activo" on public.mensajes;

do $$
declare
  v_restantes text;
begin
  select string_agg(policyname, ', ') into v_restantes
  from pg_policies
  where schemaname = 'public' and tablename = 'mensajes' and cmd = 'INSERT';
  if v_restantes is not null then
    raise exception 'HU45-B: quedan políticas INSERT sobre mensajes: %. No se cambió nada.', v_restantes;
  end if;
end $$;

commit;
