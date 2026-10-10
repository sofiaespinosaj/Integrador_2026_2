-- ============================================================
-- HU29 · M2 · PRUEBA EJECUTABLE — BEGIN … ROLLBACK, sin datos personales y sin dejar ningún cambio.
--
-- Cómo funciona: cada escenario crea UN servicio TEMPORAL (con `fecha_hora_recogida = now() + desfase`) y llama a las funciones
-- nuevas como postgres (en el editor SQL no hay JWT: las funciones reciben el usuario por parámetro, como el backend). Cada
-- escenario corre en un subbloque que SIEMPRE se revierte (error centinela ZZ999): ni el servicio, ni su historial, ni el cambio
-- de tarifa de prueba llegan a quedar guardados, y el script entero termina en ROLLBACK. Realtime solo publica lo CONFIRMADO,
-- así que ni la app del cliente ni la del conductor ven nada.
-- Los ids se TOMAN de filas que ya existen (solo se leen; nunca se devuelven): un vehículo con su PROPIO cliente
-- (vehiculos.cliente_id, como exige el backend), un tipo de lavado ACTIVO (el trigger servicios_precio lanza error si el tipo no
-- existe o está inactivo) y un conductor (de preferencia verificado; servicios solo tiene la FK conductor_id → conductores(id) y
-- ningún trigger de servicios exige más: leído en las migraciones HU06/HU09 y en C0). Si falta alguno, dice «omitida».
-- Al INICIO se fijan, dentro de la transacción, umbral = 120 y tarifa = NULL (el ROLLBACK lo revierte): la prueba no depende del
-- estado actual de parametros_cancelacion.
-- La función usa now() (hora de INICIO de la transacción), por eso `now() + 120 minutos` da EXACTAMENTE 120:00 de diferencia: los
-- bordes 119:59, 120:00 y 120:01 se prueban sin deriva.
-- La cifra 1234.5 que aparece abajo es SOLO un valor de prueba dentro de la transacción (la tarifa real sigue sin definir).
-- Si un escenario falla por un error inesperado, «obtenido» trae el SQLSTATE y el mensaje de la base (sqlerrm) para diagnosticar.
-- Si tu editor solo muestra el resultado de la última sentencia, ejecuta desde BEGIN hasta el SELECT final SIN el ROLLBACK y luego
-- ejecuta ROLLBACK. Esperado: todo_ok = true.
-- ============================================================
begin;

-- Estado de partida FIJO (se revierte con el ROLLBACK final).
update public.parametros_cancelacion set umbral_minutos = 120, tarifa_desplazamiento = null;

-- Filas base: el vehículo y su propio cliente; tipo de lavado activo; conductor.
create temp table t_base on commit drop as
select c.id as cliente_id, c.user_id as user_id, v.id as vehiculo_id,
       (select t.id from public.tipos_lavado t where t.activo order by t.id limit 1) as tipo_lavado_id,
       (select d.id from public.conductores d order by (d.estado_verificacion = 'verificado') desc, d.id limit 1) as conductor_id
  from public.vehiculos v join public.clientes c on c.id = v.cliente_id
 order by v.id limit 1;

create function pg_temp.nuevo(p_estado estado_servicio, p_conductor boolean, p_desfase interval) returns uuid
language plpgsql as $f$
declare v uuid := gen_random_uuid();
begin
  insert into public.servicios (id, cliente_id, vehiculo_id, conductor_id, tipo_lavado_id, fecha_hora_recogida,
      direccion_recogida, latitud_recogida, longitud_recogida, direccion_entrega, latitud_entrega, longitud_entrega, estado)
  select v, b.cliente_id, b.vehiculo_id, case when p_conductor then b.conductor_id end, b.tipo_lavado_id,
         now() + p_desfase, 'prueba', 0, 0, 'prueba', 0, 0, p_estado
    from t_base b;
  return v;
end $f$;

create function pg_temp.escenario(
  p_estado text, p_conductor boolean, p_desfase interval, p_accion text,
  p_cotizo boolean default false, p_aplica boolean default null, p_monto numeric default null,
  p_tarifa numeric default null, p_ajeno boolean default false
) returns jsonb language plpgsql as $f$
declare
  v_id uuid; v_user uuid; res jsonb; r1 jsonb; r2 jsonb; salida jsonb;
begin
  begin
    if p_tarifa is not null then
      update public.parametros_cancelacion set tarifa_desplazamiento = p_tarifa;   -- valor de PRUEBA, se revierte
    end if;
    v_id := pg_temp.nuevo(p_estado::estado_servicio, p_conductor, p_desfase);
    select b.user_id into v_user from t_base b;
    if p_ajeno then v_user := gen_random_uuid(); end if;

    if p_accion = 'cotizar' then
      res := public.cotizar_cancelacion_servicio(v_id, v_user);
    elsif p_accion = 'cancelar' or p_accion = 'cancelar_dos_veces' then
      r1 := public.cancelar_servicio_cliente(v_id, v_user, p_cotizo, p_aplica, p_monto);
      res := r1;
      if p_accion = 'cancelar_dos_veces' then
        r2 := public.cancelar_servicio_cliente(v_id, v_user, p_cotizo, p_aplica, p_monto);
        res := jsonb_build_object('r1', r1 ->> 'resultado', 'r2', r2 ->> 'resultado',
                                  'mismo_cancelado_at', (r1 ->> 'canceladoAt') = (r2 ->> 'canceladoAt'));
      end if;
      res := res || jsonb_build_object(
        'fila', (select jsonb_build_object('estado', s.estado, 'cobro', s.cobro_desplazamiento,
                                           'monto', s.monto_cobro_desplazamiento,
                                           'cancelado_por_ok', s.cancelado_por = v_user,
                                           'cancelado_at_ok', s.cancelado_at is not null)
                   from public.servicios s where s.id = v_id),
        'historial_cancelado', (select coalesce(jsonb_agg(jsonb_build_object('rol', h.rol, 'motivo', h.motivo,
                                                                            'actor_ok', h.actor = v_user)), '[]'::jsonb)
                                  from public.historial_estados h where h.servicio_id = v_id and h.estado = 'cancelado'));
    end if;
    raise exception using errcode = 'ZZ999', message = res::text;
  exception
    when sqlstate 'ZZ999' then salida := sqlerrm::jsonb;
    when others then salida := jsonb_build_object('error', sqlstate, 'mensaje', sqlerrm);
  end;
  return salida;
end $f$;

create temp table t_resultado (j jsonb) on commit drop;

do $$
declare v_pagos_antes bigint := (select count(*) from public.pagos);
begin
  if not exists (select 1 from t_base where tipo_lavado_id is not null and conductor_id is not null) then
    insert into t_resultado values (jsonb_build_object('omitida', 'faltan filas base (vehículo con cliente, tipo de lavado activo o conductor)'));
    return;
  end if;

  insert into t_resultado
  with raw(n, o) as (values
    -- Cotizaciones: los bordes del umbral (120 min), con conductor
    ('B01 120:01 · conductor_asignado',  pg_temp.escenario('conductor_asignado', true,  interval '120 minutes 1 second',  'cotizar')),
    ('B02 120:00 · conductor_asignado',  pg_temp.escenario('conductor_asignado', true,  interval '120 minutes',           'cotizar')),
    ('B03 119:59 · conductor_asignado',  pg_temp.escenario('conductor_asignado', true,  interval '119 minutes 59 seconds','cotizar')),
    ('B04 0 min · conductor_asignado',   pg_temp.escenario('conductor_asignado', true,  interval '0',                     'cotizar')),
    ('B05 -1 min · conductor_asignado',  pg_temp.escenario('conductor_asignado', true,  interval '-1 minute',             'cotizar')),
    ('B06 119:59 · solicitado sin conductor', pg_temp.escenario('solicitado',    false, interval '119 minutes 59 seconds','cotizar')),
    ('B07 -1 min · solicitado sin conductor', pg_temp.escenario('solicitado',    false, interval '-1 minute',             'cotizar')),
    ('B08 30 min · en_camino_recogida',  pg_temp.escenario('en_camino_recogida', true,  interval '30 minutes',            'cotizar')),
    ('B09 30 min · inspeccion_inicial',  pg_temp.escenario('inspeccion_inicial', true,  interval '30 minutes',            'cotizar')),
    ('B10 3 h · conductor_asignado',     pg_temp.escenario('conductor_asignado', true,  interval '3 hours',               'cotizar')),
    ('B11 119:59 con tarifa de prueba',  pg_temp.escenario('conductor_asignado', true,  interval '119 minutes 59 seconds','cotizar', p_tarifa => 1234.5)),
    ('B12 119:59 con tarifa sin definir',pg_temp.escenario('conductor_asignado', true,  interval '119 minutes 59 seconds','cotizar')),
    ('B13 servicio ya cancelado',        pg_temp.escenario('cancelado',          true,  interval '30 minutes',            'cotizar')),
    ('B14 ajeno',                        pg_temp.escenario('conductor_asignado', true,  interval '30 minutes',            'cotizar', p_ajeno => true)),
    -- Cancelaciones
    ('C01 sin cotización y con cobro',   pg_temp.escenario('conductor_asignado', true,  interval '1 hour',  'cancelar')),
    ('C02 cotizó con cobro (monto sin definir)', pg_temp.escenario('conductor_asignado', true, interval '1 hour', 'cancelar', true, true, null)),
    ('C03 solicitado sin conductor, sin cotización', pg_temp.escenario('solicitado', false, interval '30 minutes', 'cancelar')),
    ('C04 cotizó sin cobro (3 h)',       pg_temp.escenario('conductor_asignado', true,  interval '3 hours', 'cancelar', true, false, null)),
    ('C05 cotizó sin cobro pero ya hay cobro', pg_temp.escenario('conductor_asignado', true, interval '1 hour', 'cancelar', true, false, null)),
    ('C06 cotizó monto sin definir pero la tarifa cambió', pg_temp.escenario('conductor_asignado', true, interval '1 hour', 'cancelar', true, true, null, 1234.5)),
    ('C07 cotizó el monto vigente',      pg_temp.escenario('conductor_asignado', true,  interval '1 hour', 'cancelar', true, true, 1234.5, 1234.5)),
    ('C08 dos veces',                    pg_temp.escenario('conductor_asignado', true,  interval '1 hour', 'cancelar_dos_veces', true, true, null)),
    ('C09 servicio_finalizado',          pg_temp.escenario('servicio_finalizado', true, interval '1 hour', 'cancelar', true, false, null)),
    ('C10 inspeccion_inicial',           pg_temp.escenario('inspeccion_inicial',  true,  interval '1 hour', 'cancelar', true, false, null)),
    ('C11 ajeno',                        pg_temp.escenario('conductor_asignado', true,  interval '1 hour', 'cancelar', true, true, null, null, true)),
    ('C12 ya cancelado',                 pg_temp.escenario('cancelado',          true,  interval '1 hour', 'cancelar', true, true, null))
  ), ev as (
    select n, o,
      case left(n, 3)
        when 'B01' then o ->> 'aplicaCobro' = 'false' and (o ->> 'minutosRestantes')::int = 120
        when 'B02' then o ->> 'aplicaCobro' = 'false' and (o ->> 'minutosRestantes')::int = 120 and o ->> 'bajoUmbral' = 'false'
        when 'B03' then o ->> 'aplicaCobro' = 'true'  and (o ->> 'minutosRestantes')::int = 119 and o ->> 'bajoUmbral' = 'true'
        when 'B04' then o ->> 'aplicaCobro' = 'true'  and o ->> 'horaVencida' = 'true' and (o ->> 'minutosRestantes')::int = 0
        when 'B05' then o ->> 'aplicaCobro' = 'true'  and o ->> 'horaVencida' = 'true'
        when 'B06' then o ->> 'aplicaCobro' = 'false' and o ->> 'estadoPermiteCancelar' = 'true' and o ->> 'bajoUmbral' = 'true'
        when 'B07' then o ->> 'aplicaCobro' = 'false' and o ->> 'estadoPermiteCancelar' = 'true'
        when 'B08' then o ->> 'aplicaCobro' = 'true'
        when 'B09' then o ->> 'estadoPermiteCancelar' = 'false' and o ->> 'aplicaCobro' = 'false'
        when 'B10' then o ->> 'aplicaCobro' = 'false' and o ->> 'limiteSinCobro' is not null
        when 'B11' then o ->> 'aplicaCobro' = 'true'  and (o ->> 'monto')::numeric = 1234.5
        when 'B12' then o ->> 'aplicaCobro' = 'true'  and (o -> 'monto') = 'null'::jsonb
        when 'B13' then o ->> 'estadoPermiteCancelar' = 'false' and o ->> 'aplicaCobro' = 'false'
        when 'B14' then o ->> 'error' = 'ES404'
        when 'C01' then o ->> 'resultado' = 'cambio_cotizacion' and o -> 'cotizacion' ->> 'aplicaCobro' = 'true'
        when 'C02' then o ->> 'resultado' = 'cancelado' and o -> 'fila' ->> 'estado' = 'cancelado'
                    and o -> 'fila' ->> 'cobro' = 'true' and (o -> 'fila' -> 'monto') = 'null'::jsonb
                    and (o -> 'fila' ->> 'cancelado_por_ok') = 'true' and (o -> 'fila' ->> 'cancelado_at_ok') = 'true'
                    and o -> 'historial_cancelado' -> 0 ->> 'rol' = 'cliente'
                    and o -> 'historial_cancelado' -> 0 ->> 'actor_ok' = 'true'
                    and o -> 'historial_cancelado' -> 0 ->> 'motivo' like 'cobro:bajo_umbral;minutos=60;umbral=%'
                    and jsonb_array_length(o -> 'historial_cancelado') = 1
        when 'C03' then o ->> 'resultado' = 'cancelado' and o -> 'fila' ->> 'cobro' = 'false'
                    and o -> 'historial_cancelado' -> 0 ->> 'motivo' like 'sin_cobro:sin_conductor;minutos=30;umbral=%'
        when 'C04' then o ->> 'resultado' = 'cancelado' and o -> 'fila' ->> 'cobro' = 'false'
                    and o -> 'historial_cancelado' -> 0 ->> 'motivo' like 'sin_cobro:sobre_umbral;minutos=180;umbral=%'
        when 'C05' then o ->> 'resultado' = 'cambio_cotizacion'
        when 'C06' then o ->> 'resultado' = 'cambio_cotizacion' and (o -> 'cotizacion' ->> 'monto')::numeric = 1234.5
        when 'C07' then o ->> 'resultado' = 'cancelado' and (o -> 'fila' ->> 'monto')::numeric = 1234.5 and o -> 'fila' ->> 'cobro' = 'true'
        when 'C08' then o ->> 'r1' = 'cancelado' and o ->> 'r2' = 'idempotente' and o ->> 'mismo_cancelado_at' = 'true'
                    and jsonb_array_length(o -> 'historial_cancelado') = 1
        when 'C09' then o ->> 'error' = 'ES409'
        when 'C10' then o ->> 'error' = 'ES409'
        when 'C11' then o ->> 'error' = 'ES404'
        when 'C12' then o ->> 'resultado' = 'idempotente'
      end as ok
    from raw
  )
  select jsonb_build_object(
    'todo_ok', bool_and(coalesce(ok, false)) and (select count(*) from public.pagos) = v_pagos_antes,
    'pagos_sin_cambio', (select count(*) from public.pagos) = v_pagos_antes,
    'casos', jsonb_agg(jsonb_build_object('caso', n, 'ok', ok, 'obtenido', o) order by n))
  from ev;
end $$;

select j as m2_prueba_bordes from t_resultado;

rollback;
