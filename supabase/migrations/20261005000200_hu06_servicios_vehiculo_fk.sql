-- HU06 — Llave foránea servicios.vehiculo_id → vehiculos(id).
-- La base no la tiene (desfase con el repositorio): hoy se podría borrar un vehículo con servicios y
-- dejar servicios.vehiculo_id apuntando a la nada. Acción de borrado: NO ACTION (conserva el historial;
-- borrar un vehículo con servicios falla con el código 23503, que HU03 traduce a un 409).
-- Precondición verificada el 2026-10-04: vehiculos.id es llave primaria y servicios tiene 0 filas.
-- Idempotente: si la llave ya existe no hace nada; si hubiera filas huérfanas, falla con un mensaje claro
-- y no cambia nada.
begin;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'servicios_vehiculo_id_fkey'
      and conrelid = 'public.servicios'::regclass
  ) then
    if exists (
      select 1 from public.servicios s
      where not exists (select 1 from public.vehiculos v where v.id = s.vehiculo_id)
    ) then
      raise exception 'Hay servicios con vehiculo_id que no existe en vehiculos; corrígelos antes de crear la llave';
    end if;

    alter table public.servicios
      add constraint servicios_vehiculo_id_fkey
      foreign key (vehiculo_id) references public.vehiculos(id) on delete no action;
  end if;
end
$$;

commit;
