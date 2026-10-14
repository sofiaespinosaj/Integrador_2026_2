-- ============================================================
-- HU29 · MIGRACIÓN 2 de 3 · la función única de cancelación del cliente   (NO EJECUTADA — la ejecuta Sofía)
-- ENTREGA E1. Requiere la migración 1. Nada llama todavía a lo que crea: es seguro ejecutarla sola.
--
-- Crea tres funciones:
--   · cancelacion_evaluar(...)            AUXILIAR: la regla, en UN solo lugar (la usan las otras dos). Sin EXECUTE para nadie
--                                         (la llaman las funciones SECURITY DEFINER, que corren como postgres).
--   · cotizar_cancelacion_servicio(...)   SOLO LECTURA (STABLE): lo que pasaría si el cliente cancelara ahora.
--   · cancelar_servicio_cliente(...)      regla + comparación con lo que el cliente VIO + cancelación atómica + registro.
-- Las dos últimas: SECURITY DEFINER, search_path = public, pg_temp (como cambiar_estado_servicio), EXECUTE solo service_role.
--
-- REGLA (todo con now() de la base; el reloj del teléfono y el del backend NO intervienen):
--   faltan = fecha_hora_recogida − now()
--   estados cancelables: solicitado, conductor_asignado, en_camino_recogida
--   aplica cobro ⇔ estado cancelable Y conductor_id no nulo Y faltan < umbral_minutos   (exactamente el umbral → NO cobra)
--   monto = tarifa_desplazamiento vigente (NULL si no está definida); solo cuando aplica cobro
-- now() es la hora de INICIO de la transacción: dentro de un BEGIN … ROLLBACK los bordes (120:00 exactos) se prueban sin deriva.
--
-- Resultados de cancelar_servicio_cliente (jsonb): resultado = 'cancelado' | 'idempotente' | 'cambio_cotizacion'.
--   'cambio_cotizacion' NO escribe nada: trae la cotización nueva (bandera o monto distintos de lo que el cliente vio, o
--   sin cotización enviada y con cobro). El backend lo traduce a 409 CANCELACION_CAMBIO.
-- Errores (SQLSTATE propios, clase «ES», como la HU09): ES400 datos · ES404 servicio inexistente o ajeno (mismo error)
--   · ES409 el servicio ya no está en un estado cancelable (hint: estado actual) · ES500 faltan los parámetros.
-- Concurrencia: select … for update ANTES de decidir; el UPDATE lleva el estado en el WHERE. Una asignación o un avance
--   concurrente (cambiar_estado_servicio) tiene un solo ganador: el perdedor ve el estado nuevo y recibe ES409.
-- Historial: la función fija las variables motor.* (rol 'cliente', actor = el usuario, motivo con código) y el trigger
--   servicios_historial (HU09) las lee. Motivos: cobro:bajo_umbral;minutos=N;umbral=U · sin_cobro:sobre_umbral;… ·
--   sin_cobro:sin_conductor;… (menos del umbral pero sin conductor).
-- Guardia: se detiene si registrar_cambio_estado NO es la definición con motor.* (md5 del cuerpo sin \r, 2026-10-10).
-- No toca: cancelar_servicio (la cierra la migración 3), proteger_campos_servicio, cambiar_estado_servicio.
-- Verificación: sql/M2-verificar.sql y sql/M2-prueba-bordes.sql (BEGIN … ROLLBACK) · Reversa: sql/M2-reversa.sql
-- ============================================================
begin;

do $$
declare
  v_md5 text;
begin
  if to_regclass('public.parametros_cancelacion') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'servicios'
                       and column_name = 'monto_cobro_desplazamiento') then
    raise exception 'Ejecuta primero la migración 1 (parametros_cancelacion / monto_cobro_desplazamiento no existen)';
  end if;
  if (select count(*) from public.parametros_cancelacion) <> 1 then
    raise exception 'parametros_cancelacion debe tener exactamente una fila';
  end if;
  select md5(replace(p.prosrc, E'\r', '')) into v_md5
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'registrar_cambio_estado';
  if v_md5 is distinct from 'ed8f36533213c11908874af4a9f42170' then
    raise exception 'registrar_cambio_estado no es la definición esperada (md5 %): no se continúa', v_md5;
  end if;
end $$;

-- 1. La regla, en un solo lugar --------------------------------------------------------
create or replace function public.cancelacion_evaluar(
  p_estado     estado_servicio,
  p_conductor  uuid,
  p_recogida   timestamptz,
  p_ahora      timestamptz
) returns jsonb
 language plpgsql
 stable
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_umbral  integer;
  v_tarifa  numeric;
  v_faltan  interval;
  v_permite boolean;
  v_bajo    boolean;
  v_aplica  boolean;
begin
  select pc.umbral_minutos, pc.tarifa_desplazamiento into v_umbral, v_tarifa
    from parametros_cancelacion pc where pc.id;
  if not found then
    raise exception 'Faltan los parámetros de cancelación' using errcode = 'ES500', hint = 'parametros';
  end if;

  v_faltan  := p_recogida - p_ahora;
  v_permite := p_estado in ('solicitado', 'conductor_asignado', 'en_camino_recogida');
  v_bajo    := v_faltan < make_interval(mins => v_umbral);          -- exactamente el umbral NO es «bajo»
  v_aplica  := v_permite and p_conductor is not null and v_bajo;

  return jsonb_build_object(
    'estadoPermiteCancelar', v_permite,
    'aplicaCobro',           v_aplica,
    'monto',                 case when v_aplica then v_tarifa end,         -- NULL = tarifa sin definir
    'minutosRestantes',      greatest(floor(extract(epoch from v_faltan) / 60), 0)::integer,
    'horaVencida',           v_faltan <= interval '0',
    'limiteSinCobro',        p_recogida - make_interval(mins => v_umbral),
    'conductorAsignado',     p_conductor is not null,
    'bajoUmbral',            v_bajo,
    'umbralMinutos',         v_umbral,
    'ahora',                 p_ahora
  );
end $function$;

revoke all on function public.cancelacion_evaluar(estado_servicio, uuid, timestamptz, timestamptz)
  from public, anon, authenticated, service_role;

-- 2. Cotización (solo lectura) ---------------------------------------------------------
create or replace function public.cotizar_cancelacion_servicio(
  p_servicio_id uuid,
  p_user_id     uuid
) returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  s servicios;
begin
  if p_servicio_id is null or p_user_id is null then
    raise exception 'Datos incompletos' using errcode = 'ES400', hint = 'datos';
  end if;
  -- Del cliente de ese usuario; uno ajeno y uno inexistente dan el mismo error.
  select sv.* into s
    from servicios sv join clientes c on c.id = sv.cliente_id
   where sv.id = p_servicio_id and c.user_id = p_user_id;
  if not found then
    raise exception 'Servicio no encontrado' using errcode = 'ES404';
  end if;
  return public.cancelacion_evaluar(s.estado, s.conductor_id, s.fecha_hora_recogida, now());
end $function$;

-- 3. Cancelación ---------------------------------------------------------------------------
create or replace function public.cancelar_servicio_cliente(
  p_servicio_id  uuid,
  p_user_id      uuid,
  p_cotizo       boolean default false,   -- ¿el cliente envió lo que vio?
  p_aplica_visto boolean default null,
  p_monto_visto  numeric default null
) returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  s          servicios;
  v_cliente  uuid;
  v_ahora    timestamptz := now();
  v_eval     jsonb;
  v_aplica   boolean;
  v_monto    numeric;
  v_motivo   text;
  v_filas    integer;
begin
  if p_servicio_id is null or p_user_id is null then
    raise exception 'Datos incompletos' using errcode = 'ES400', hint = 'datos';
  end if;

  select c.id into v_cliente from clientes c where c.user_id = p_user_id;
  if v_cliente is null then
    raise exception 'Servicio no encontrado' using errcode = 'ES404';
  end if;

  -- Bloquea la fila ANTES de decidir: una asignación o un avance concurrente espera (o ya terminó) y se ve su resultado.
  select sv.* into s from servicios sv where sv.id = p_servicio_id and sv.cliente_id = v_cliente for update;
  if not found then
    raise exception 'Servicio no encontrado' using errcode = 'ES404';
  end if;

  -- Reintento: ya cancelado → lo guardado, sin escribir ni comparar con la cotización enviada.
  if s.estado = 'cancelado' then
    return jsonb_build_object(
      'resultado',   'idempotente',
      'aplicoCobro', s.cobro_desplazamiento,
      'monto',       s.monto_cobro_desplazamiento,
      'canceladoAt', s.cancelado_at,
      'conductorId', null);
  end if;

  v_eval := public.cancelacion_evaluar(s.estado, s.conductor_id, s.fecha_hora_recogida, v_ahora);
  if not (v_eval ->> 'estadoPermiteCancelar')::boolean then
    raise exception 'El servicio ya no se puede cancelar' using errcode = 'ES409', hint = s.estado::text;
  end if;

  v_aplica := (v_eval ->> 'aplicaCobro')::boolean;
  v_monto  := (v_eval ->> 'monto')::numeric;      -- NULL si no aplica cobro o si la tarifa no está definida

  -- Lo cobrado = lo que la pantalla mostró. Si cambió la bandera o el monto (nunca los segundos), no se cancela.
  -- Sin cotización enviada: solo se cancela si NO hay cobro (compatibilidad con la app anterior a la entrega 2).
  if (p_cotizo and (p_aplica_visto is distinct from v_aplica or p_monto_visto is distinct from v_monto))
     or (not p_cotizo and v_aplica) then
    return jsonb_build_object('resultado', 'cambio_cotizacion', 'cotizacion', v_eval);
  end if;

  v_motivo := case
                when v_aplica                                  then 'cobro:bajo_umbral'
                when (v_eval ->> 'bajoUmbral')::boolean        then 'sin_cobro:sin_conductor'
                else                                                'sin_cobro:sobre_umbral'
              end
              || ';minutos=' || (v_eval ->> 'minutosRestantes') || ';umbral=' || (v_eval ->> 'umbralMinutos');

  -- Variables de transacción que lee registrar_cambio_estado (HU09); valen solo para este servicio.
  perform set_config('motor.servicio', p_servicio_id::text, true);
  perform set_config('motor.actor',    p_user_id::text,     true);
  perform set_config('motor.rol',      'cliente',           true);
  perform set_config('motor.motivo',   v_motivo,            true);

  update servicios
     set estado                     = 'cancelado',
         cancelado_at               = v_ahora,
         cancelado_por              = p_user_id,
         cobro_desplazamiento       = v_aplica,
         monto_cobro_desplazamiento = v_monto
   where id = p_servicio_id
     and estado in ('solicitado', 'conductor_asignado', 'en_camino_recogida');
  get diagnostics v_filas = row_count;

  perform set_config('motor.servicio', '', true);
  perform set_config('motor.actor',    '', true);
  perform set_config('motor.rol',      '', true);
  perform set_config('motor.motivo',   '', true);

  if v_filas <> 1 then
    raise exception 'El servicio ya no se puede cancelar' using errcode = 'ES409', hint = s.estado::text;
  end if;

  return jsonb_build_object(
    'resultado',   'cancelado',
    'aplicoCobro', v_aplica,
    'monto',       v_monto,
    'canceladoAt', v_ahora,
    'conductorId', s.conductor_id);          -- para el notificador (HU23); nulo si no había conductor
end $function$;

-- Revocación explícita: Supabase concede EXECUTE por defecto a anon y authenticated en las funciones nuevas.
revoke all on function public.cotizar_cancelacion_servicio(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cotizar_cancelacion_servicio(uuid, uuid) to service_role;

revoke all on function public.cancelar_servicio_cliente(uuid, uuid, boolean, boolean, numeric) from public, anon, authenticated;
grant execute on function public.cancelar_servicio_cliente(uuid, uuid, boolean, boolean, numeric) to service_role;

notify pgrst, 'reload schema';

commit;
