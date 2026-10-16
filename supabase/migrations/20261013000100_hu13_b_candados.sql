-- ============================================================
-- HU13 · MIGRACIÓN B de 4 · candados de evidencia y funciones de la inspección   (NO EJECUTADA — la ejecuta Sofía)
-- Requiere la migración A.
--
-- Qué hace:
--   1. Triggers que protegen la evidencia INCLUSO con la llave de servicio (el service_role no salta triggers):
--        inspeccion_fotos  · INSERT: solo entra como «subida» y solo en una inspección en curso; la hora (created_at) la pone la base.
--                          · UPDATE: id, inspeccion_id, angulo, intento, foto_url, clave_toma, metricas, aceptable, problemas y
--                                    created_at NUNCA cambian. El estado solo avanza: subida→confirmada|descartada|reemplazada y
--                                    confirmada→reemplazada (todo con la inspección en curso). Al confirmar, confirmada_at la fija la base.
--                          · DELETE: solo cuando la inspección ya no existe (cascada); un DELETE directo falla.
--        inspecciones      · INSERT: siempre en curso. UPDATE: servicio_id y tipo no cambian; en_curso→cerrada exige cerrada_por y
--                                    cerrada_at lo fija la base; una inspección cerrada no cambia estado, cerrada_por, cerrada_at ni
--                                    version_plantilla (las columnas de IA/kilometraje/aceptación SÍ pueden seguir cambiando: son de HU14/15/19).
--                          · DELETE: solo cuando el servicio ya no existe (cascada).
--        TRUNCATE de las dos tablas queda bloqueado (los triggers de fila no lo detectan).
--   2. CASCADAS (RF-28): el DELETE de una foto o de una inspección se permite SOLO si su padre ya no existe. En un ON DELETE
--      CASCADE el padre ya fue borrado cuando corre el DELETE del hijo, así que borrar un servicio con fotos confirmadas sigue
--      funcionando (limpieza de test:hu13, probar-flujo-hu33.mjs); un DELETE directo sobre la foto o la inspección falla.
--   3. Dos funciones SECURITY INVOKER, ejecutables solo por service_role, para que el backend haga en UNA transacción lo que
--      supabase-js no puede: hu13_registrar_toma (reemplazo + nueva fila + idempotencia por clave_toma + tope de intentos) y hu13_cerrar_inspeccion
--      (verifica obligatorios, descarta lo pendiente y cierra).
-- Qué NO toca: funciones, triggers o políticas existentes. search_path = public, pg_temp en todas las funciones nuevas.
-- Guardia: se detiene si falta la migración A. Se puede repetir (create or replace / drop trigger if exists, solo nombres hu13_*).
-- Verificación: B-verificar.sql y prueba-ejecutable.sql · Reversa: B-reversa.sql
-- ============================================================
begin;

do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'inspeccion_fotos' and column_name = 'clave_toma') then
    raise exception 'Ejecuta primero la migración A (falta inspeccion_fotos.clave_toma)';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'inspecciones' and column_name = 'cerrada_at') then
    raise exception 'Ejecuta primero la migración A (falta inspecciones.cerrada_at)';
  end if;
end $$;

-- 1. inspecciones ----------------------------------------------------------------
create or replace function public.hu13_inspeccion_antes_insert()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.estado is distinct from 'en_curso' or new.cerrada_por is not null or new.cerrada_at is not null then
    raise exception 'Una inspección nueva siempre empieza en curso';
  end if;
  return new;
end $function$;

create or replace function public.hu13_inspeccion_antes_update()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.servicio_id is distinct from old.servicio_id or new.tipo is distinct from old.tipo then
    raise exception 'El servicio y el tipo de una inspección no se pueden cambiar';
  end if;
  if old.estado = 'cerrada' then
    -- Solo se protegen las columnas de la HU13: las de IA, kilometraje y aceptación (HU14/15/19) siguen siendo editables.
    if new.estado is distinct from old.estado
       or new.cerrada_por is distinct from old.cerrada_por
       or new.cerrada_at is distinct from old.cerrada_at
       or new.version_plantilla is distinct from old.version_plantilla then
      raise exception 'La inspección está cerrada y no se puede modificar';
    end if;
  elsif new.estado = 'cerrada' then
    if new.cerrada_por is null then
      raise exception 'Cerrar una inspección exige indicar quién la cierra';
    end if;
    new.cerrada_at := clock_timestamp();      -- hora del servidor: se ignora lo que mande el cliente
  elsif new.cerrada_por is not null or new.cerrada_at is not null then
    raise exception 'Una inspección en curso no puede tener datos de cierre';
  end if;
  return new;
end $function$;

create or replace function public.hu13_inspeccion_antes_delete()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  -- En un ON DELETE CASCADE desde servicios el servicio ya fue borrado cuando corre este trigger. Un DELETE directo, no.
  if exists (select 1 from servicios s where s.id = old.servicio_id) then
    raise exception 'Una inspección no se borra';
  end if;
  return old;
end $function$;

-- 2. inspeccion_fotos ------------------------------------------------------------
create or replace function public.hu13_foto_antes_insert()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado text;
begin
  select i.estado into v_estado from inspecciones i where i.id = new.inspeccion_id;
  if v_estado is not null and v_estado <> 'en_curso' then
    raise exception 'La inspección está cerrada: no admite más fotos';
  end if;
  if new.estado is distinct from 'subida' or new.confirmada_por is not null or new.confirmada_at is not null then
    raise exception 'Una foto nueva siempre entra como subida';
  end if;
  new.created_at := clock_timestamp();        -- hora del servidor
  return new;
end $function$;

create or replace function public.hu13_foto_antes_update()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado text;
begin
  if new.id is distinct from old.id
     or new.inspeccion_id is distinct from old.inspeccion_id
     or new.angulo is distinct from old.angulo
     or new.intento is distinct from old.intento
     or new.foto_url is distinct from old.foto_url
     or new.clave_toma is distinct from old.clave_toma
     or new.metricas is distinct from old.metricas
     or new.aceptable is distinct from old.aceptable
     or new.problemas is distinct from old.problemas
     or new.created_at is distinct from old.created_at then
    raise exception 'Los datos de una foto de la inspección no se pueden modificar';
  end if;

  if new.estado = old.estado then
    if new.con_advertencias is distinct from old.con_advertencias
       or new.confirmada_por is distinct from old.confirmada_por
       or new.confirmada_at is distinct from old.confirmada_at then
      raise exception 'La confirmación de una foto no se puede modificar';
    end if;
    return new;
  end if;

  select i.estado into v_estado from inspecciones i where i.id = old.inspeccion_id;
  if v_estado is distinct from 'en_curso' then
    raise exception 'La inspección está cerrada: sus fotos no cambian';
  end if;

  if old.estado = 'subida' and new.estado = 'confirmada' then
    if new.confirmada_por is null then
      raise exception 'Confirmar una foto exige indicar quién la confirma';
    end if;
    new.confirmada_at := clock_timestamp();   -- hora del servidor
  elsif (old.estado = 'subida' and new.estado in ('descartada', 'reemplazada'))
     or (old.estado = 'confirmada' and new.estado = 'reemplazada') then
    if new.con_advertencias is distinct from old.con_advertencias
       or new.confirmada_por is distinct from old.confirmada_por
       or new.confirmada_at is distinct from old.confirmada_at then
      raise exception 'La confirmación de una foto no se puede modificar';
    end if;
  else
    raise exception 'Cambio de estado de foto no permitido (% a %)', old.estado, new.estado;
  end if;
  return new;
end $function$;

create or replace function public.hu13_foto_antes_delete()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  -- En la cascada desde inspecciones (o desde servicios) la inspección ya no existe. Un DELETE directo, sí.
  if exists (select 1 from inspecciones i where i.id = old.inspeccion_id) then
    raise exception 'Las fotos de una inspección no se borran';
  end if;
  return old;
end $function$;

create or replace function public.hu13_bloquear_truncate()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  raise exception 'No se puede vaciar %: es evidencia', tg_table_name;
end $function$;

-- 3. Triggers (idempotentes) -----------------------------------------------------
drop trigger if exists hu13_inspeccion_ins on public.inspecciones;
create trigger hu13_inspeccion_ins before insert on public.inspecciones
  for each row execute function public.hu13_inspeccion_antes_insert();
drop trigger if exists hu13_inspeccion_upd on public.inspecciones;
create trigger hu13_inspeccion_upd before update on public.inspecciones
  for each row execute function public.hu13_inspeccion_antes_update();
drop trigger if exists hu13_inspeccion_del on public.inspecciones;
create trigger hu13_inspeccion_del before delete on public.inspecciones
  for each row execute function public.hu13_inspeccion_antes_delete();
drop trigger if exists hu13_inspeccion_trunc on public.inspecciones;
create trigger hu13_inspeccion_trunc before truncate on public.inspecciones
  for each statement execute function public.hu13_bloquear_truncate();

drop trigger if exists hu13_foto_ins on public.inspeccion_fotos;
create trigger hu13_foto_ins before insert on public.inspeccion_fotos
  for each row execute function public.hu13_foto_antes_insert();
drop trigger if exists hu13_foto_upd on public.inspeccion_fotos;
create trigger hu13_foto_upd before update on public.inspeccion_fotos
  for each row execute function public.hu13_foto_antes_update();
drop trigger if exists hu13_foto_del on public.inspeccion_fotos;
create trigger hu13_foto_del before delete on public.inspeccion_fotos
  for each row execute function public.hu13_foto_antes_delete();
drop trigger if exists hu13_foto_trunc on public.inspeccion_fotos;
create trigger hu13_foto_trunc before truncate on public.inspeccion_fotos
  for each statement execute function public.hu13_bloquear_truncate();

-- 4. Funciones del backend (solo service_role) -------------------------------------
-- Registra una toma, todo en UNA transacción y con la fila de la inspección bloqueada (FOR UPDATE), que serializa las tomas simultáneas:
--   · idempotente por clave_toma: si la clave ya existe PARA ESTA inspección Y ESTE ángulo devuelve esa toma (repetida = true);
--     si la clave existe pero es de otra inspección u otro ángulo → H1303 (clave_toma_no_valida);
--   · inspección cerrada → H1301 (inspeccion_cerrada);
--   · tope de intentos por ángulo (p_max_intentos, obligatorio; lo manda el backend, hoy 8) → H1302 (demasiados_intentos);
--   · marca como reemplazada la toma vigente del ángulo y crea la fila nueva con intento + 1.
-- SQLSTATE propios (H13xx) para que el backend distinga los errores sin leer mensajes.
create or replace function public.hu13_registrar_toma(
  p_inspeccion_id uuid,
  p_angulo        text,
  p_clave_toma    uuid,
  p_ruta          text,
  p_metricas      jsonb,
  p_aceptable     boolean,
  p_problemas     jsonb,
  p_max_intentos  integer
) returns jsonb
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado  text;
  v_foto    public.inspeccion_fotos;
  v_intento integer;
begin
  if p_max_intentos is null or p_max_intentos < 1 then
    raise exception 'p_max_intentos no es válido';
  end if;

  select i.estado into v_estado from inspecciones i where i.id = p_inspeccion_id for update;
  if v_estado is null then
    raise exception 'inspeccion_no_existe' using errcode = 'P0002';
  end if;

  select * into v_foto from inspeccion_fotos f where f.clave_toma = p_clave_toma;
  if found then
    if v_foto.inspeccion_id is distinct from p_inspeccion_id or v_foto.angulo is distinct from p_angulo then
      raise exception 'clave_toma_no_valida' using errcode = 'H1303';
    end if;
    return jsonb_build_object('repetida', true, 'foto', to_jsonb(v_foto));
  end if;

  if v_estado <> 'en_curso' then
    raise exception 'inspeccion_cerrada' using errcode = 'H1301';
  end if;

  select coalesce(max(f.intento), 0) + 1 into v_intento
    from inspeccion_fotos f where f.inspeccion_id = p_inspeccion_id and f.angulo = p_angulo;
  if v_intento > p_max_intentos then
    raise exception 'demasiados_intentos' using errcode = 'H1302';
  end if;

  update inspeccion_fotos f set estado = 'reemplazada'
   where f.inspeccion_id = p_inspeccion_id and f.angulo = p_angulo and f.estado in ('subida', 'confirmada');

  insert into inspeccion_fotos (inspeccion_id, angulo, foto_url, intento, clave_toma, metricas, aceptable, problemas)
  values (p_inspeccion_id, p_angulo, p_ruta, v_intento, p_clave_toma, p_metricas, p_aceptable, coalesce(p_problemas, '[]'::jsonb))
  returning * into v_foto;

  return jsonb_build_object('repetida', false, 'foto', to_jsonb(v_foto));
end $function$;

-- Cierra la inspección: exige una toma CONFIRMADA por cada ángulo obligatorio (lista que manda el backend desde la plantilla),
-- descarta las tomas pendientes (subidas sin confirmar) y cierra. Repetirla sobre una inspección cerrada es idempotente.
create or replace function public.hu13_cerrar_inspeccion(
  p_inspeccion_id uuid,
  p_actor         uuid,
  p_obligatorios  text[],
  p_version       integer
) returns jsonb
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado text;
  v_faltan text[];
begin
  select i.estado into v_estado from inspecciones i where i.id = p_inspeccion_id for update;
  if v_estado is null then
    raise exception 'inspeccion_no_existe' using errcode = 'P0002';
  end if;
  if v_estado = 'cerrada' then
    return jsonb_build_object('cerrada', true, 'repetida', true);
  end if;

  select coalesce(array_agg(u.o order by u.ord), '{}') into v_faltan
    from unnest(p_obligatorios) with ordinality as u(o, ord)
   where not exists (select 1 from inspeccion_fotos f
                      where f.inspeccion_id = p_inspeccion_id and f.angulo = u.o and f.estado = 'confirmada');
  if cardinality(v_faltan) > 0 then
    return jsonb_build_object('cerrada', false, 'faltan', to_jsonb(v_faltan));
  end if;

  update inspeccion_fotos f set estado = 'descartada'
   where f.inspeccion_id = p_inspeccion_id and f.estado = 'subida';
  update inspecciones i set estado = 'cerrada', cerrada_por = p_actor, version_plantilla = p_version
   where i.id = p_inspeccion_id;

  return jsonb_build_object('cerrada', true, 'repetida', false);
end $function$;

revoke all on function public.hu13_registrar_toma(uuid, text, uuid, text, jsonb, boolean, jsonb, integer) from public, anon, authenticated;
grant execute on function public.hu13_registrar_toma(uuid, text, uuid, text, jsonb, boolean, jsonb, integer) to service_role;
revoke all on function public.hu13_cerrar_inspeccion(uuid, uuid, text[], integer) from public, anon, authenticated;
grant execute on function public.hu13_cerrar_inspeccion(uuid, uuid, text[], integer) to service_role;

commit;
