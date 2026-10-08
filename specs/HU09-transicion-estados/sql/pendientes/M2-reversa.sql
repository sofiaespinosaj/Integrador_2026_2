-- HU09 · M2 · REVERSA (NO EJECUTADA). Quita la función y la matriz. Hazlo DESPUÉS de reversar la migración 3 (el candado)
-- y de retirar el backend nuevo: sin la función, el endpoint de transición responde 500.
begin;
drop function if exists public.cambiar_estado_servicio(uuid, estado_servicio, estado_servicio, uuid, text, text, uuid);
drop table if exists public.transiciones_estado;
commit;
