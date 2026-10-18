-- ============================================================
-- HU15 · MIGRACIÓN E · notificaciones del reporte en tiempo real   (NO EJECUTADA — la ejecuta Sofía)
--
-- Qué hace (todo nuevo; no toca ninguna tabla ni función existente):
--   1. Crea public.notificaciones: una fila por aviso a un usuario (al cliente cuando le envían el reporte; al conductor cuando el cliente no lo
--      acepta). Textos fijos del backend, sin datos personales. user_id SIN FK a auth.users (misma regla de HU33: el uuid puede quedar
--      huérfano al anonimizar). servicio_id con ON DELETE CASCADE: borrar el servicio borra sus notificaciones (como inspecciones y reportes).
--   2. Permisos: el backend (service_role) SELECT, INSERT y UPDATE solo de leida_at (privilegio por columna): la app lista y marca leídas por el
--      backend. El usuario (authenticated) solo LEE las suyas (RLS), lo justo para recibirlas por Realtime. Nadie las borra desde la API; no se vacían.
--   3. Trigger: leida_at la pone la base (now()) la primera vez y ya no cambia ni vuelve a NULL; ninguna otra columna cambia.
--   4. Realtime: la tabla entra en la publicación supabase_realtime (como «mensajes» del chat) para que la app reciba el aviso al instante.
--      Supabase Realtime respeta la RLS: cada usuario solo recibe las suyas.
-- Guardia: se detiene si falta servicios o la publicación supabase_realtime. Se puede repetir (if not exists / create or replace).
-- Verificación: E-verificar.sql · Reversa: E-reversa.sql
-- ============================================================
begin;

do $$
begin
  if to_regclass('public.servicios') is null then
    raise exception 'Falta la tabla servicios: no se continúa';
  end if;
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise exception 'Falta la publicación supabase_realtime: no se continúa';
  end if;
end $$;

-- 1. Tabla -----------------------------------------------------------------------
create table if not exists public.notificaciones (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  servicio_id uuid not null references public.servicios(id) on delete cascade,
  tipo        text not null check (tipo in ('reporte_enviado', 'reporte_no_aceptado')),
  titulo      text not null check (char_length(titulo) between 1 and 120),
  texto       text not null check (char_length(texto) between 1 and 300),
  -- Ruta de la app a la que lleva (solo caracteres de ruta; nunca una URL externa).
  ruta        text not null check (char_length(ruta) <= 200 and ruta ~ '^/[A-Za-z0-9/_%-]+$'),
  leida_at    timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists notificaciones_usuario_idx on public.notificaciones (user_id, created_at desc);
create index if not exists notificaciones_servicio_idx on public.notificaciones (servicio_id);

comment on table public.notificaciones is 'HU15: avisos del reporte de estado inicial (los crea el backend; el usuario los lee y los marca leídos). En Realtime.';
comment on column public.notificaciones.user_id is 'HU15: destinatario (user id de auth). Sin FK a auth.users (regla HU33).';
comment on column public.notificaciones.leida_at is 'HU15: hora del SERVIDOR (la fija el trigger hu15_notificacion_antes_update) la primera vez que se marca leída.';

-- 2. Permisos ----------------------------------------------------------------------
alter table public.notificaciones enable row level security;
revoke all on table public.notificaciones from public, anon, authenticated, service_role;
grant select, insert on table public.notificaciones to service_role;
grant update (leida_at) on table public.notificaciones to service_role;
grant select on table public.notificaciones to authenticated;

-- Una versión anterior de esta migración daba al usuario permiso para marcar leídas; ahora lo hace el backend: se quita su política si existe.
drop policy if exists "destinatario_marca_leida_notificaciones" on public.notificaciones;
drop policy if exists "destinatario_lee_notificaciones" on public.notificaciones;
create policy "destinatario_lee_notificaciones" on public.notificaciones
  for select to authenticated
  using (user_id = (select auth.uid()));


-- 3. Trigger -------------------------------------------------------------------------
create or replace function public.hu15_notificacion_antes_update()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.id is distinct from old.id or new.user_id is distinct from old.user_id or new.servicio_id is distinct from old.servicio_id
     or new.tipo is distinct from old.tipo or new.titulo is distinct from old.titulo or new.texto is distinct from old.texto
     or new.ruta is distinct from old.ruta or new.created_at is distinct from old.created_at then
    raise exception 'Una notificación no se modifica' using errcode = 'H1510';
  end if;
  if old.leida_at is not null then
    new.leida_at := old.leida_at;          -- ya leída: no cambia ni vuelve a NULL
  elsif new.leida_at is not null then
    new.leida_at := now();                 -- hora del servidor: se ignora lo que mande la app
  end if;
  return new;
end $function$;

create or replace function public.hu15_notificacion_bloquear_truncate()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  raise exception 'No se puede vaciar notificaciones' using errcode = 'H1510';
end $function$;

drop trigger if exists hu15_notificacion_upd on public.notificaciones;
create trigger hu15_notificacion_upd before update on public.notificaciones
  for each row execute function public.hu15_notificacion_antes_update();
drop trigger if exists hu15_notificacion_trunc on public.notificaciones;
create trigger hu15_notificacion_trunc before truncate on public.notificaciones
  for each statement execute function public.hu15_notificacion_bloquear_truncate();

revoke all on function public.hu15_notificacion_antes_update() from public, anon, authenticated;
revoke all on function public.hu15_notificacion_bloquear_truncate() from public, anon, authenticated;

-- 4. Realtime --------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notificaciones') then
    alter publication supabase_realtime add table public.notificaciones;
  end if;
end $$;

commit;
