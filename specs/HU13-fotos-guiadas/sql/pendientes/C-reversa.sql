-- HU13 · C · REVERSA   (NO EJECUTADA — solo si hay que deshacer la migración C)
-- Devuelve las dos tablas a como estaban el 2026-10-13: todos los privilegios para anon y authenticated y las políticas
-- originales. ⚠ Eso REABRE el hueco (cliente y conductor podían editar la inspección). Úsala solo si algo de la app depende
-- de esas políticas, y avisa al equipo.
-- Las 7 sentencias CREATE POLICY NO se escribieron a mano: salen tal cual de la consulta 02 (clave "crear_politicas") y están entre
-- las marcas INICIO/FIN de abajo. El centinela quedó en false. Antes de recrearlas se borran por nombre (repetible).
begin;

do $$
declare
  c_falta_pegar_politicas constant boolean := false;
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

-- Devuelve el permiso por defecto (EXECUTE para PUBLIC, anon y authenticated) a las 7 funciones de trigger de la migración B.
grant execute on function
  public.hu13_inspeccion_antes_insert(),
  public.hu13_inspeccion_antes_update(),
  public.hu13_inspeccion_antes_delete(),
  public.hu13_foto_antes_insert(),
  public.hu13_foto_antes_update(),
  public.hu13_foto_antes_delete(),
  public.hu13_bloquear_truncate()
to public, anon, authenticated;

drop policy if exists admin_todo on public.inspeccion_fotos;
drop policy if exists conductor_sube_fotos on public.inspeccion_fotos;
drop policy if exists participantes_ven_fotos on public.inspeccion_fotos;
drop policy if exists admin_todo on public.inspecciones;
drop policy if exists conductor_crea_inspeccion on public.inspecciones;
drop policy if exists participantes_actualizan_inspeccion on public.inspecciones;
drop policy if exists participantes_ven_inspecciones on public.inspecciones;

-- >>> INICIO de "crear_politicas" (consulta 02, 2026-10-13), pegado SIN modificar <<<
create policy admin_todo on public.inspeccion_fotos as PERMISSIVE for ALL to authenticated using (es_admin()) with check (es_admin());
create policy conductor_sube_fotos on public.inspeccion_fotos as PERMISSIVE for INSERT to authenticated with check ((EXISTS ( SELECT 1
   FROM inspecciones i
  WHERE ((i.id = inspeccion_fotos.inspeccion_id) AND es_conductor_de(i.servicio_id)))));
create policy participantes_ven_fotos on public.inspeccion_fotos as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM inspecciones i
  WHERE ((i.id = inspeccion_fotos.inspeccion_id) AND es_participante(i.servicio_id)))));
create policy admin_todo on public.inspecciones as PERMISSIVE for ALL to authenticated using (es_admin()) with check (es_admin());
create policy conductor_crea_inspeccion on public.inspecciones as PERMISSIVE for INSERT to authenticated with check (es_conductor_de(servicio_id));
create policy participantes_actualizan_inspeccion on public.inspecciones as PERMISSIVE for UPDATE to authenticated using (es_participante(servicio_id)) with check (es_participante(servicio_id));
create policy participantes_ven_inspecciones on public.inspecciones as PERMISSIVE for SELECT to authenticated using (es_participante(servicio_id));
-- >>> FIN de "crear_politicas" <<<

commit;
