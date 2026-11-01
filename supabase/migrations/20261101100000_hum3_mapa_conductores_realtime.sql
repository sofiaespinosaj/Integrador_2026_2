-- ============================================================
-- HUM3 — Mapa de visibilidad en tiempo real de conductores
-- 
-- 1. Asegura que la tabla ubicaciones_conductor forme parte de la
--    publicación supabase_realtime para emitir eventos de telemetría en vivo.
-- 2. Crea índice compuesto optimizado para la consulta de última coordenada por conductor.
-- 3. Expone la función RPC obtener_conductores_disponibles_mapa para el Backend/Dashboard.
--
-- REVERSIÓN (DOWN):
-- begin;
-- do $$
-- begin
--   if exists (
--     select 1 from pg_publication_tables 
--     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ubicaciones_conductor'
--   ) then
--     alter publication supabase_realtime drop table public.ubicaciones_conductor;
--   end if;
-- end $$;
-- drop function if exists public.obtener_conductores_disponibles_mapa();
-- drop index if exists public.idx_ubicaciones_conductor_reciente;
-- commit;
-- ============================================================

begin;

-- 1. Asegurar que ubicaciones_conductor publique eventos en supabase_realtime
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables 
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ubicaciones_conductor'
    ) then
      alter publication supabase_realtime add table public.ubicaciones_conductor;
    end if;
  end if;
end;
$$;

-- 2. Índice compuesto para acelerar la resolución de la última coordenada de cada conductor
create index if not exists idx_ubicaciones_conductor_reciente 
  on public.ubicaciones_conductor (conductor_id, created_at desc);

-- 3. Función RPC para obtener los conductores disponibles con su última ubicación
create or replace function public.obtener_conductores_disponibles_mapa()
returns table (
  conductor_id uuid,
  nombre text,
  apellido text,
  telefono text,
  estado_disponibilidad text,
  latitud float8,
  longitud float8,
  ultima_actualizacion timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.id as conductor_id,
    c.nombre,
    c.apellido,
    c.telefono,
    c.estado_disponibilidad,
    uc.latitud,
    uc.longitud,
    uc.created_at as ultima_actualizacion
  from public.conductores c
  join lateral (
    select u.latitud, u.longitud, u.created_at
    from public.ubicaciones_conductor u
    where u.conductor_id = c.id
    order by u.created_at desc
    limit 1
  ) uc on true
  where c.estado_disponibilidad = 'disponible'
    and (c.estado_verificacion = 'verificado');
$$;

-- Permisos de ejecución: solo service_role (backend de NestJS)
revoke execute on function public.obtener_conductores_disponibles_mapa() from public, anon, authenticated;
grant execute on function public.obtener_conductores_disponibles_mapa() to service_role;

commit;
