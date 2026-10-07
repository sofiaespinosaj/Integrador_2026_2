-- ============================================================
-- HU09 · MIGRACIÓN 2 de 4 · motor de transición   (NO EJECUTADA — la ejecuta Sofía)
-- Requiere la migración 1. Nada llama todavía a lo que crea: es seguro ejecutarla sola.
--
--   1. Tabla transiciones_estado: la MATRIZ como dato (86 filas). Sin políticas: solo service_role.
--   2. Función cambiar_estado_servicio(...): SECURITY DEFINER, search_path = public, pg_temp (como anonimizar_cuenta),
--      EXECUTE solo service_role. Valida la matriz y el rol, comprueba el vínculo del conductor con join explícito,
--      comprueba que el actor admin existe en administradores (misma columna que es_admin(): user_id), aplica
--      UPDATE ... WHERE id AND estado = esperado (comparar y cambiar) y distingue idempotente / conflicto.
--      p_actor es obligatorio para conductor y admin; para el rol «sistema» (sin uuid) puede ser nulo.
--
-- Códigos de error (SQLSTATE propios, clase «ES»; el backend los traduce a HTTP):
--   ES400 datos o motivo inválidos (hint: datos | actor | rol | motivo | conductor_requerido | conductor_no_aplica)
--         (hint «rol» también cuando el actor «admin» no existe en administradores)
--   ES404 servicio inexistente o (conductor) no asignado a él — mismo error para no revelar nada
--   ES409 el servicio ya no está en el estado esperado (hint: estado actual)
--   ES422 transición no permitida para ese rol (hint: origen>destino)
--   ES423 conductor no apto (hint: conductor_no_existe | conductor_no_verificado | conductor_no_disponible |
--                                  conductor_cuenta_no_activa)
-- Verificación: M2-verificar.sql · Reversa: M2-reversa.sql
-- ============================================================
begin;

do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'historial_estados' and column_name = 'motivo') then
    raise exception 'Ejecuta primero la migración 1 (historial_estados.motivo no existe)';
  end if;
  -- La matriz se siembra por la posición de cada estado en el enum: si alguien lo reordena, se detiene.
  if enum_range(null::estado_servicio)::text[] is distinct from array[
       'solicitado', 'conductor_asignado', 'en_camino_recogida', 'inspeccion_inicial', 'en_camino_lavadero',
       'en_lavadero', 'lavado_en_proceso', 'lavado_terminado', 'en_camino_regreso', 'vehiculo_entregado',
       'servicio_finalizado', 'cancelado'] then
    raise exception 'El orden del enum estado_servicio no es el esperado: no se siembra la matriz';
  end if;
end $$;

-- 1. La matriz ------------------------------------------------------------------
create table if not exists public.transiciones_estado (
  origen          estado_servicio not null,
  destino         estado_servicio not null,
  rol             text            not null check (rol in ('conductor', 'admin', 'sistema')),
  requiere_motivo boolean         not null,
  primary key (origen, destino, rol),
  check (origen <> destino)
);
alter table public.transiciones_estado enable row level security;   -- sin políticas: solo service_role
revoke all on table public.transiciones_estado from public, anon, authenticated;
grant select on table public.transiciones_estado to service_role;

with e as (
  select v as estado, n::int as n from unnest(enum_range(null::estado_servicio)) with ordinality as t(v, n)
), par as (
  select o.estado as origen, d.estado as destino, o.n as no, d.n as nd
    from e o cross join e d where o.n <> d.n
)
insert into public.transiciones_estado (origen, destino, rol, requiere_motivo)
select origen, destino, rol, motivo from (
  -- conductor asignado: de a un paso, de conductor_asignado (2) hasta vehiculo_entregado (10)
  select origen, destino, 'conductor'::text, false from par where no between 2 and 9 and nd = no + 1
  union all  -- admin: asignación (1→2), sin motivo
  select origen, destino, 'admin'::text, false from par where no = 1 and nd = 2
  union all  -- admin: finalizar (10→11)
  select origen, destino, 'admin'::text, false from par where no = 10 and nd = 11
  union all  -- sistema: finalizar
  select origen, destino, 'sistema'::text, false from par where no = 10 and nd = 11
  union all  -- admin: cancelar desde solicitado, conductor_asignado o en_camino_recogida, con motivo
  select origen, destino, 'admin'::text, true from par where no in (1, 2, 3) and nd = 12
  union all  -- admin: corregir entre los hitos 2 a 10 (retroceder, saltar, avanzar), con motivo
  select origen, destino, 'admin'::text, true from par where no between 2 and 10 and nd between 2 and 10
) x(origen, destino, rol, motivo)
on conflict do nothing;

-- 2. La función única -----------------------------------------------------------
create or replace function public.cambiar_estado_servicio(
  p_servicio_id     uuid,
  p_estado_esperado estado_servicio,
  p_estado_destino  estado_servicio,
  p_actor           uuid,
  p_rol             text,
  p_motivo          text default null,
  p_conductor_id    uuid default null
) returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_motivo         text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_requiere_motivo boolean;
  v_asignacion      boolean := (p_estado_esperado = 'solicitado' and p_estado_destino = 'conductor_asignado');
  v_conductor_actor uuid;      -- conductores.id de quien actúa (rol conductor)
  v_verificacion    text;
  v_disponibilidad  text;
  v_user_conductor  uuid;
  v_filas           int;
  v_estado          estado_servicio;
  v_conductor_serv  uuid;
begin
  if p_servicio_id is null or p_estado_esperado is null or p_estado_destino is null then
    raise exception 'Datos incompletos' using errcode = 'ES400', hint = 'datos';
  end if;
  if p_rol is null or p_rol not in ('conductor', 'admin', 'sistema') then
    raise exception 'Rol no válido' using errcode = 'ES400', hint = 'rol';
  end if;
  -- El actor es obligatorio salvo para «sistema» (no tiene uuid).
  if p_rol <> 'sistema' and p_actor is null then
    raise exception 'Falta el actor' using errcode = 'ES400', hint = 'actor';
  end if;
  -- Defensa en profundidad: el admin que queda como evidencia debe existir en administradores
  -- (es_admin() busca por administradores.user_id; aquí no se usa porque depende de auth.uid()).
  if p_rol = 'admin' and not exists (select 1 from administradores a where a.user_id = p_actor) then
    raise exception 'El actor no es administrador' using errcode = 'ES400', hint = 'rol';
  end if;
  if v_motivo is not null and char_length(v_motivo) > 500 then
    raise exception 'Motivo demasiado largo' using errcode = 'ES400', hint = 'motivo';
  end if;

  -- Vínculo del conductor: join explícito (es_conductor_de / es_conductor_verificado usan auth.uid()).
  if p_rol = 'conductor' then
    select c.id into v_conductor_actor from conductores c where c.user_id = p_actor;
    if v_conductor_actor is null then
      raise exception 'Servicio no encontrado' using errcode = 'ES404';
    end if;
  end if;

  -- Matriz (si el destino es el mismo estado no es una transición: se resuelve más abajo como idempotente).
  if p_estado_esperado <> p_estado_destino then
    select t.requiere_motivo into v_requiere_motivo
      from transiciones_estado t
     where t.origen = p_estado_esperado and t.destino = p_estado_destino and t.rol = p_rol;
    if not found then
      raise exception 'Transición no permitida' using errcode = 'ES422',
        hint = p_estado_esperado::text || '>' || p_estado_destino::text;
    end if;
    if v_requiere_motivo and (v_motivo is null or char_length(v_motivo) < 10) then
      raise exception 'Motivo obligatorio' using errcode = 'ES400', hint = 'motivo';
    end if;

    if v_asignacion then
      if p_conductor_id is null then
        raise exception 'Falta el conductor' using errcode = 'ES400', hint = 'conductor_requerido';
      end if;
      select c.estado_verificacion::text, c.estado_disponibilidad::text, c.user_id
        into v_verificacion, v_disponibilidad, v_user_conductor
        from conductores c where c.id = p_conductor_id;
      if not found then
        raise exception 'Conductor no encontrado' using errcode = 'ES423', hint = 'conductor_no_existe';
      end if;
      if v_verificacion is distinct from 'verificado' then
        raise exception 'Conductor no verificado' using errcode = 'ES423', hint = 'conductor_no_verificado';
      end if;
      if v_disponibilidad is not distinct from 'inactivo' then
        raise exception 'Conductor no disponible' using errcode = 'ES423', hint = 'conductor_no_disponible';
      end if;
      if exists (select 1 from estado_cuenta ec where ec.user_id = v_user_conductor and ec.estado <> 'activa') then
        raise exception 'Cuenta del conductor no activa' using errcode = 'ES423', hint = 'conductor_cuenta_no_activa';
      end if;
    elsif p_conductor_id is not null then
      raise exception 'El conductor solo se envía al asignar' using errcode = 'ES400', hint = 'conductor_no_aplica';
    end if;

    -- Actor, rol y motivo para el trigger (valen solo en esta transacción y solo para este servicio).
    perform set_config('motor.servicio', p_servicio_id::text, true);
    perform set_config('motor.actor', coalesce(p_actor::text, ''), true);
    perform set_config('motor.rol', p_rol, true);
    perform set_config('motor.motivo', coalesce(v_motivo, ''), true);

    -- Comparar y cambiar. El conductor solo puede avanzar SU servicio (el vínculo va dentro del WHERE).
    update servicios s
       set estado        = p_estado_destino,
           conductor_id  = case when v_asignacion then p_conductor_id else s.conductor_id end,
           cancelado_at  = case when p_estado_destino = 'cancelado' then now() else s.cancelado_at end,
           cancelado_por = case when p_estado_destino = 'cancelado' then p_actor else s.cancelado_por end
     where s.id = p_servicio_id
       and s.estado = p_estado_esperado
       and (p_rol <> 'conductor' or s.conductor_id = v_conductor_actor);
    get diagnostics v_filas = row_count;

    perform set_config('motor.servicio', '', true);
    perform set_config('motor.actor', '', true);
    perform set_config('motor.rol', '', true);
    perform set_config('motor.motivo', '', true);

    if v_filas = 1 then
      return jsonb_build_object('resultado', 'cambiado', 'estado', p_estado_destino);
    end if;
  end if;

  -- Ninguna fila cambió: ¿ya estaba en el destino (reintento) o cambió por otro lado (conflicto)?
  select s.estado, s.conductor_id into v_estado, v_conductor_serv from servicios s where s.id = p_servicio_id;
  if not found then
    raise exception 'Servicio no encontrado' using errcode = 'ES404';
  end if;
  if p_rol = 'conductor' and v_conductor_serv is distinct from v_conductor_actor then
    raise exception 'Servicio no encontrado' using errcode = 'ES404';
  end if;
  if v_estado = p_estado_destino and (not v_asignacion or v_conductor_serv is not distinct from p_conductor_id) then
    return jsonb_build_object('resultado', 'idempotente', 'estado', v_estado);
  end if;
  raise exception 'El servicio cambió de estado' using errcode = 'ES409', hint = v_estado::text;
end $function$;

-- Revocación explícita: Supabase concede EXECUTE por defecto a anon y authenticated en las funciones nuevas.
revoke all on function public.cambiar_estado_servicio(uuid, estado_servicio, estado_servicio, uuid, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.cambiar_estado_servicio(uuid, estado_servicio, estado_servicio, uuid, text, text, uuid)
  to service_role;

-- Que PostgREST vea la función de inmediato (inofensivo si ya la veía).
notify pgrst, 'reload schema';

commit;
