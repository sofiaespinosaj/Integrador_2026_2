-- HU13 · C · REVERSA   (NO EJECUTADA — solo si hay que deshacer la migración C)
-- Devuelve las dos tablas a como estaban el 2026-10-13: todos los privilegios para anon y authenticated y las políticas
-- originales. ⚠ Eso REABRE el hueco (cliente y conductor podían editar la inspección). Úsala solo si algo de la app depende
-- de esas políticas, y avisa al equipo.
-- Las sentencias CREATE POLICY NO se escriben a mano: salen ya armadas de la consulta 02 (clave "crear_politicas").
-- Pega esas sentencias en el bloque marcado y cambia el centinela a false. Mientras valga true, el script se detiene.
begin;

do $$
declare
  c_falta_pegar_politicas constant boolean := true;
begin
  if c_falta_pegar_politicas then
    raise exception 'Falta pegar las sentencias CREATE POLICY de la consulta 02 (crear_politicas) y poner el centinela en false';
  end if;
end $$;

drop policy if exists admin_ve_fotos on public.inspeccion_fotos;
drop policy if exists conductor_asignado_ve_fotos on public.inspeccion_fotos;
drop policy if exists admin_ve_inspeccion on public.inspecciones;
drop policy if exists conductor_asignado_ve_inspeccion on public.inspecciones;

grant all on table public.inspecciones, public.inspeccion_fotos to anon, authenticated;

-- >>> PEGAR AQUÍ las sentencias de "crear_politicas" de la consulta 02 <<<

commit;
