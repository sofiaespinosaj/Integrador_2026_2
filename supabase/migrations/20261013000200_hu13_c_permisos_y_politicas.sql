-- ============================================================
-- HU13 · MIGRACIÓN C de 4 · permisos y políticas de inspecciones e inspeccion_fotos   (NO EJECUTADA — la ejecuta Sofía)
-- Requiere las migraciones A y B. CAMBIA PERMISOS Y POLÍTICAS DE TABLAS COMPARTIDAS: puerta de aprobación y aviso al equipo.
--
-- Hueco que cierra (consulta 01): hoy cliente Y conductor pueden hacer UPDATE de cualquier columna de inspecciones
-- (participantes_actualizan_inspeccion), ambos leen las fotos directo (participantes_ven_fotos), el conductor inserta fotos por
-- la API saltándose la validación (conductor_sube_fotos), anon y authenticated tienen todos los privilegios de tabla y admin_todo
-- (ALL) permite borrar y modificar evidencia.
--
-- Qué hace (misma disciplina que la HU09 sobre historial_estados):
--   1. REVOKE ALL a anon y authenticated sobre las dos tablas; authenticated recupera solo SELECT (lo filtra RLS).
--   2. Borra TODAS las políticas actuales de las dos tablas (la guardia comprueba antes que son exactamente las que vimos).
--   3. Crea solo políticas de SELECT: el conductor ASIGNADO al servicio y el administrador. El cliente no ve nada (la HU15
--      abrirá su lectura). Toda escritura va por el backend con la llave de servicio (BYPASSRLS), que además pasa por los
--      triggers de la migración B.
-- Qué NO toca: el script de la HU33 (usa la llave de servicio), service_role, servicios, conductores ni evidencias_lavado.
-- Guardia: se detiene si las políticas actuales no son las que vimos (md5 de su definición) y reconoce si ya se aplicó.
--   ⚠ Los dos md5 salen de la consulta 02 (md5_politicas). Mientras valgan 'PENDIENTE_CONSULTA_02' el script se detiene.
-- Verificación: C-verificar.sql y prueba-ejecutable.sql · Reversa: C-reversa.sql (sus CREATE POLICY salen de la consulta 02)
-- ============================================================
begin;

do $$
declare
  c_md5_inspecciones constant text := 'PENDIENTE_CONSULTA_02';
  c_md5_fotos        constant text := 'PENDIENTE_CONSULTA_02';
  v_md5_i  text;
  v_md5_f  text;
  v_ya_i   boolean;
  v_ya_f   boolean;
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'inspeccion_fotos' and column_name = 'clave_toma') then
    raise exception 'Ejecuta primero la migración A';
  end if;
  if to_regprocedure('public.hu13_registrar_toma(uuid, text, uuid, text, jsonb, boolean, jsonb)') is null then
    raise exception 'Ejecuta primero la migración B';
  end if;
  if to_regprocedure('public.es_admin()') is null then
    raise exception 'No existe es_admin(): no se continúa';
  end if;

  -- Misma fórmula que la consulta 02 (md5 sin \r no aplica: son cadenas de pg_policies, no código pegado).
  select md5(coalesce(string_agg(p.policyname || ':' || p.cmd || ':' || array_to_string(p.roles, ',') || ':' ||
             coalesce(p.qual, '') || ':' || coalesce(p.with_check, ''), '|' order by p.policyname), ''))
    into v_md5_i from pg_policies p where p.schemaname = 'public' and p.tablename = 'inspecciones';
  select md5(coalesce(string_agg(p.policyname || ':' || p.cmd || ':' || array_to_string(p.roles, ',') || ':' ||
             coalesce(p.qual, '') || ':' || coalesce(p.with_check, ''), '|' order by p.policyname), ''))
    into v_md5_f from pg_policies p where p.schemaname = 'public' and p.tablename = 'inspeccion_fotos';

  -- ¿Ya está aplicada? (exactamente las políticas nuevas)
  select coalesce(array_agg(p.policyname::text order by p.policyname) = array['admin_ve_inspeccion', 'conductor_asignado_ve_inspeccion'], false)
    into v_ya_i from pg_policies p where p.schemaname = 'public' and p.tablename = 'inspecciones';
  select coalesce(array_agg(p.policyname::text order by p.policyname) = array['admin_ve_fotos', 'conductor_asignado_ve_fotos'], false)
    into v_ya_f from pg_policies p where p.schemaname = 'public' and p.tablename = 'inspeccion_fotos';

  if c_md5_inspecciones = 'PENDIENTE_CONSULTA_02' or c_md5_fotos = 'PENDIENTE_CONSULTA_02' then
    raise exception 'Falta pegar los md5 de la consulta 02 (md5_politicas) en esta guardia';
  end if;
  if not v_ya_i and v_md5_i is distinct from c_md5_inspecciones then
    raise exception 'Las políticas de inspecciones no son las esperadas (md5 %): no se continúa', v_md5_i;
  end if;
  if not v_ya_f and v_md5_f is distinct from c_md5_fotos then
    raise exception 'Las políticas de inspeccion_fotos no son las esperadas (md5 %): no se continúa', v_md5_f;
  end if;
end $$;

-- 1. Privilegios: la app solo lee (y RLS filtra) ----------------------------------
revoke all on table public.inspecciones, public.inspeccion_fotos from anon, authenticated;
grant select on table public.inspecciones, public.inspeccion_fotos to authenticated;

-- 2. Fuera todas las políticas actuales ---------------------------------------------
do $$
declare
  r record;
begin
  for r in select p.policyname, p.tablename from pg_policies p
            where p.schemaname = 'public' and p.tablename in ('inspecciones', 'inspeccion_fotos') loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

alter table public.inspecciones     enable row level security;
alter table public.inspeccion_fotos enable row level security;

-- 3. Solo lectura: conductor asignado y administrador -------------------------------
create policy conductor_asignado_ve_inspeccion on public.inspecciones
  for select to authenticated
  using (exists (select 1
                   from public.servicios s
                   join public.conductores c on c.id = s.conductor_id
                  where s.id = inspecciones.servicio_id
                    and c.user_id = (select auth.uid())));

create policy admin_ve_inspeccion on public.inspecciones
  for select to authenticated
  using (public.es_admin());

create policy conductor_asignado_ve_fotos on public.inspeccion_fotos
  for select to authenticated
  using (exists (select 1
                   from public.inspecciones i
                   join public.servicios s on s.id = i.servicio_id
                   join public.conductores c on c.id = s.conductor_id
                  where i.id = inspeccion_fotos.inspeccion_id
                    and c.user_id = (select auth.uid())));

create policy admin_ve_fotos on public.inspeccion_fotos
  for select to authenticated
  using (public.es_admin());

commit;
