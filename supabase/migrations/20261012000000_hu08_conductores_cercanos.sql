-- ============================================================
-- HU08 — Motor de Asignación de Conductores
--
-- 1. Función conductores_cercanos: devuelve hasta p_limite conductores
--    disponibles ordenados por distancia usando la última ubicación GPS
--    registrada en `ubicaciones_conductor`.
-- 2. No crea tablas ni columnas nuevas.
-- ============================================================

begin;

-- Función que el cron del backend llama via RPC para obtener los candidatos más cercanos.
-- Parámetros:
--   p_lat   → latitud del punto de recogida del servicio
--   p_lon   → longitud del punto de recogida del servicio
--   p_limite → número máximo de conductores a devolver (usualmente 5)
--
-- Retorna: tabla con conductor_id (uuid) y distancia_m (metros, float8)
create or replace function public.conductores_cercanos(
  p_lat   float8,
  p_lon   float8,
  p_limite int default 5
)
returns table(conductor_id uuid, distancia_m float8)
language sql
stable
security definer   -- solo la service_role key puede llamarla desde el backend
set search_path = public
as $$
  select
    c.id   as conductor_id,
    -- Fórmula Haversine en SQL (no requiere PostGIS)
    6371000.0 * acos(
      least(1.0, greatest(-1.0,
        cos(radians(p_lat)) * cos(radians(uc.latitud))
        * cos(radians(uc.longitud) - radians(p_lon))
        + sin(radians(p_lat)) * sin(radians(uc.latitud))
      ))
    ) as distancia_m
  from conductores c
  -- La posición más reciente por conductor
  join lateral (
    select latitud, longitud
    from ubicaciones_conductor u
    where u.conductor_id = c.id
    order by u.created_at desc
    limit 1
  ) uc on true
  where c.estado_disponibilidad = 'disponible'
  order by distancia_m asc
  limit p_limite;
$$;

-- Solo la service_role key (el backend) puede ejecutarla; los clientes anon/authenticated no.
revoke execute on function public.conductores_cercanos(float8, float8, int) from public, anon, authenticated;
grant  execute on function public.conductores_cercanos(float8, float8, int) to service_role;

commit;
