-- HU09 · M1 · REVERSA (NO EJECUTADA). Devuelve el trigger, la política y los permisos a como estaban el 2026-10-07.
-- La función se restaura con el cuerpo EXACTO de la consulta 1 (md5 del cuerpo: 0c1e4d77789977d19174e60fb2f1dabc, el mismo
-- que comprueba la guardia de M1). Las columnas actor/rol/motivo se DEJAN (son nulables y el trigger viejo las ignora);
-- borrarlas perdería los datos que el motor ya haya guardado. Si de verdad quieres quitarlas, descomenta el último bloque.
begin;

CREATE OR REPLACE FUNCTION public.registrar_cambio_estado()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if tg_op = 'INSERT' or new.estado is distinct from old.estado then
    insert into historial_estados (servicio_id, estado, cambiado_por)
    values (new.id, new.estado, auth.uid());
  end if;
  return new;
end $function$;

drop policy if exists admin_ve_historial on public.historial_estados;
drop policy if exists admin_todo on public.historial_estados;
create policy admin_todo on public.historial_estados
  for all to authenticated using (es_admin()) with check (es_admin());

grant insert, update, delete, truncate on table public.historial_estados to authenticated, anon;

commit;

-- begin;
--   alter table public.historial_estados drop constraint if exists historial_estados_rol_check;
--   alter table public.historial_estados drop constraint if exists historial_estados_motivo_check;
--   alter table public.historial_estados drop column if exists actor, drop column if exists rol, drop column if exists motivo;
-- commit;
