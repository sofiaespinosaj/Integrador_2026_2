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
--   4. REVOKE EXECUTE (public, anon, authenticated) sobre las 7 funciones de trigger hu13_* de la migración B, que quedaron con el
--      permiso por defecto (mejora de cierre; no afecta a los triggers). hu13_registrar_toma y hu13_cerrar_inspeccion ya se cerraron en B.
-- Qué NO toca: el script de la HU33 (usa la llave de servicio), service_role, servicios, conductores ni evidencias_lavado.
-- Guardia: se detiene si las políticas actuales no son las que vimos (md5 de su definición) y reconoce si ya se aplicó.
--   Los md5 de las políticas salen de la consulta 02 (md5_politicas, 2026-10-13) y la guardia comprueba también el md5 de es_admin().
-- Verificación: C-verificar.sql y prueba-ejecutable.sql · Reversa: C-reversa.sql (sus CREATE POLICY salen de la consulta 02)
-- Políticas del conductor: usan es_conductor_de(servicio_id) (SECURITY DEFINER, "conductor asignado al servicio", consulta 03); la guardia
-- comprueba su md5. Así no dependen del RLS de servicios ni de conductores. Ver design.md §4.
-- ============================================================
begin;

do $$
declare
  -- md5 de las políticas que existen hoy (consulta 02, clave md5_politicas, 2026-10-13). Misma fórmula que en la consulta 02.
  c_md5_inspecciones constant text := '7b3cd77512e24c033e9d0bd6f638d7ab';
  c_md5_fotos        constant text := 'c03768cf6014846fb34891bdedce79ac';
  -- md5 (sin \r) del cuerpo de es_admin() que usan las políticas nuevas (consulta 02, funciones_base).
  c_md5_es_admin     constant text := '53517ae9c9efbcce43597762826a78ba';
  -- md5 (sin \r) del cuerpo de es_conductor_de(uuid) que usan las políticas del conductor (consulta 03, 2026-10-14): SECURITY DEFINER,
  -- search_path = public; equivale a «servicios s join conductores d on d.id = s.conductor_id where s.id = p_servicio and d.user_id = auth.uid()».
  c_md5_es_conductor_de constant text := 'be693843e478020def0aafbcade19996';
  v_md5_i  text;
  v_md5_f  text;
  v_md5_ea text;
  v_md5_ec text;
  v_def_ec boolean;
  v_ya_i   boolean;
  v_ya_f   boolean;
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'inspeccion_fotos' and column_name = 'clave_toma') then
    raise exception 'Ejecuta primero la migración A';
  end if;
  if to_regprocedure('public.hu13_registrar_toma(uuid, text, uuid, text, jsonb, boolean, jsonb, integer)') is null then
    raise exception 'Ejecuta primero la migración B';
  end if;

  -- es_admin(): las políticas nuevas dependen de él; si cambió, no se continúa.
  select md5(replace(p.prosrc, E'\r', '')) into v_md5_ea
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'es_admin';
  if v_md5_ea is distinct from c_md5_es_admin then
    raise exception 'es_admin() no es la definición esperada (md5 %): no se continúa', v_md5_ea;
  end if;

  -- es_conductor_de(uuid): las dos políticas del conductor dependen de él. Debe seguir siendo la misma función y SECURITY DEFINER
  -- (si no lo fuera, volvería a depender del RLS de servicios y conductores).
  select md5(replace(p.prosrc, E'\r', '')), p.prosecdef into v_md5_ec, v_def_ec
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'es_conductor_de';
  if v_md5_ec is distinct from c_md5_es_conductor_de then
    raise exception 'es_conductor_de() no es la definición esperada (md5 %): no se continúa', v_md5_ec;
  end if;
  if v_def_ec is distinct from true then
    raise exception 'es_conductor_de() ya no es SECURITY DEFINER: no se continúa';
  end if;

  -- Misma fórmula que la consulta 02 (md5 de pg_policies, no de código pegado: no hay \r que quitar).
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
  using (public.es_conductor_de(servicio_id));

create policy admin_ve_inspeccion on public.inspecciones
  for select to authenticated
  using (public.es_admin());

create policy conductor_asignado_ve_fotos on public.inspeccion_fotos
  for select to authenticated
  using (exists (select 1
                   from public.inspecciones i
                  where i.id = inspeccion_fotos.inspeccion_id
                    and public.es_conductor_de(i.servicio_id)));

create policy admin_ve_fotos on public.inspeccion_fotos
  for select to authenticated
  using (public.es_admin());

-- 4. Funciones de trigger de la migración B: nadie de la app las ejecuta a mano ------------------------------------
-- Quedaron con el permiso por defecto (EXECUTE para PUBLIC, anon y authenticated). Es inofensivo, porque una función de
-- trigger no se puede llamar como función normal, pero se cierra por orden. PostgreSQL NO comprueba EXECUTE cuando el trigger
-- se dispara (solo al crearlo), así que los triggers siguen funcionando para cualquier rol. service_role conserva su permiso.
-- hu13_registrar_toma y hu13_cerrar_inspeccion ya se cerraron en la migración B.
revoke execute on function
  public.hu13_inspeccion_antes_insert(),
  public.hu13_inspeccion_antes_update(),
  public.hu13_inspeccion_antes_delete(),
  public.hu13_foto_antes_insert(),
  public.hu13_foto_antes_update(),
  public.hu13_foto_antes_delete(),
  public.hu13_bloquear_truncate()
from public, anon, authenticated;

commit;
