-- ============================================================
-- HU11 — Telemetría GPS Conductor y Actualizaciones en Tiempo Real
--
-- 1. Permite guardar la ubicación del conductor cuando está en línea
--    incluso antes de tener un servicio asignado (servicio_id nullable).
-- 2. Asegura que la tabla conductores y licencias estén publicadas en
--    supabase_realtime para reflejar cambios de estado en vivo en la app.
-- ============================================================

begin;

-- 1. Hacer opcional la columna servicio_id en ubicaciones_conductor
alter table public.ubicaciones_conductor
  alter column servicio_id drop not null;

-- 2. Habilitar publicación en supabase_realtime para conductores
do $$
begin
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'conductores'
  ) then
    alter publication supabase_realtime add table public.conductores;
  end if;

  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'licencias_conduccion'
  ) then
    alter publication supabase_realtime add table public.licencias_conduccion;
  end if;
end;
$$;

commit;
