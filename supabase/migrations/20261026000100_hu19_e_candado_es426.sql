-- ============================================================
-- HU19 · MIGRACIÓN E · candado hacia vehiculo_entregado por el reporte comparativo (ES426)   (EJECUTADA por Sofía el 2026-10-24, de última)
--
-- Cambia UN objeto compartido de HU09: cambiar_estado_servicio. Mínimo y compatible hacia atrás: un solo bloque nuevo, justo después del bloque ES425
-- de HU18 y antes de `if v_asignacion`, que SOLO para el rol «conductor» y el destino «vehiculo_entregado» exige un reporte comparativo en estado
-- `validado_cliente` o `resuelto_admin` para ese servicio; si no, ES426 (hint reporte_comparativo_no_validado). Todo lo demás queda LITERAL
-- (el cuerpo nuevo solo añade ese bloque de 8 líneas más una en blanco: se comprobó por diff contra el de HU18-C, md5 3f92d5c3a909d5547f0c92fdc49bd372).
--   · No cambia la matriz transiciones_estado (86 filas). El admin (con motivo) y «sistema» no se afectan: el bypass del administrador sigue existiendo.
--   · ES426 está libre: los SQLSTATE propios en uso son ES400, ES404, ES409, ES422, ES423 (HU09), ES424 (HU15), ES425 (HU18) y ES500 (HU29).
--   · El orden de los candados es: ES424 (reporte inicial), ES425 (inspección final), ES426 (reporte comparativo). Sin la final cerrada, el conductor
--     recibe primero ES425.
--   · Idempotencia: el bloque va ANTES de resolver «idempotente». Si el servicio ya fue entregado por el bypass del administrador sin reporte validado,
--     un reintento del conductor recibe ES426 (igual que ES424 y ES425). Es inocuo: el servicio ya está entregado.
-- Guardia: SOLO por md5. Se detiene si el cuerpo vigente NO es el de HU18-C (3f92d5c3a909d5547f0c92fdc49bd372, sin \r) ni el de esta migración
--   (71d0e921a83cc5483a44b6212035aa7a). Antes de ejecutarla, repite consultas/00-previas-solo-lectura.sql: otra HU pudo cambiar la función desde entonces.
-- Orden: ejecútala DE ÚLTIMA, después de la D, del backend de 19-B desplegado (el botón de la app y la capa 1 ya bloquean) y de la integración en
--   verde. Aviso obligatorio al equipo: quien hizo HU09 (cambiar_estado_servicio), HU15 y HU18 (comparten la función) y HU21/HU22 (pasan por el motor).
-- Verificación: sql/E-verificar.sql (solo informa) · Reversa: sql/E-reversa.sql (restaura el cuerpo de HU18-C)
-- ============================================================
begin;

do $$
declare
  v_md5 text;
begin
  if to_regclass('public.reportes_comparativos') is null then
    raise exception 'Ejecuta primero las migraciones A, B y D de la HU19';
  end if;
  select md5(replace(p.prosrc, E'\r', '')) into v_md5
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio';
  if v_md5 is null or v_md5 not in ('3f92d5c3a909d5547f0c92fdc49bd372', '71d0e921a83cc5483a44b6212035aa7a') then
    raise exception 'cambiar_estado_servicio no es la definición esperada (md5 %): no se continúa', v_md5;
  end if;
end $$;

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

    -- HU15: el CONDUCTOR no lleva el vehículo al lavadero sin un reporte de estado inicial ACEPTADO por el cliente.
    -- El admin conserva su transición con motivo (es la salida cuando el cliente no responde); no se cambia la matriz.
    if p_rol = 'conductor' and p_estado_destino = 'en_camino_lavadero' then
      if not exists (select 1 from reportes_estado_inicial r where r.servicio_id = p_servicio_id and r.estado = 'aceptado') then
        raise exception 'Reporte inicial sin aceptar' using errcode = 'ES424', hint = 'reporte_no_aceptado';
      end if;
    end if;

    -- HU18: el CONDUCTOR no entrega el vehículo sin la inspección FINAL cerrada. El admin conserva su transición con motivo
    -- (es la salida cuando no se puede cerrar); no se cambia la matriz.
    if p_rol = 'conductor' and p_estado_destino = 'vehiculo_entregado' then
      if not exists (select 1 from inspecciones i
                      where i.servicio_id = p_servicio_id and i.tipo::text = 'final' and i.estado = 'cerrada') then
        raise exception 'Inspección final sin cerrar' using errcode = 'ES425', hint = 'inspeccion_final_no_cerrada';
      end if;
    end if;

    -- HU19: el CONDUCTOR no entrega el vehículo sin el reporte comparativo VALIDADO por el cliente o RESUELTO por el administrador. El admin conserva
    -- su transición con motivo (es la salida cuando el cliente no responde o no hay reporte); no se cambia la matriz.
    if p_rol = 'conductor' and p_estado_destino = 'vehiculo_entregado' then
      if not exists (select 1 from reportes_comparativos rc
                      where rc.servicio_id = p_servicio_id and rc.estado in ('validado_cliente', 'resuelto_admin')) then
        raise exception 'Reporte comparativo sin validar' using errcode = 'ES426', hint = 'reporte_comparativo_no_validado';
      end if;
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

revoke all on function public.cambiar_estado_servicio(uuid, estado_servicio, estado_servicio, uuid, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.cambiar_estado_servicio(uuid, estado_servicio, estado_servicio, uuid, text, text, uuid)
  to service_role;

do $$
begin
  if (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p
       where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio') is distinct from '71d0e921a83cc5483a44b6212035aa7a' then
    raise exception 'La función quedó distinta de la esperada: se revierte todo';
  end if;
end $$;

notify pgrst, 'reload schema';

commit;
