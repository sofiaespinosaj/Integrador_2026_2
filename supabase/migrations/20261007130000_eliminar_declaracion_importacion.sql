-- ============================================================
-- HU36 — Eliminar definitivamente el campo «declaración de importación» de vehículos
-- ============================================================

begin;

alter table public.vehiculos
  drop column if exists declaracion_importacion;

commit;
