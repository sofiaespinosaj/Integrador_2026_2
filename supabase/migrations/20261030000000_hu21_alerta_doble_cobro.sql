-- ================================================================================================
-- HU21: Alerta persistente de doble cobro en RPC sincronizar_intento_pago_hu21
--
-- Fecha: 2026-10-30
-- Contexto: Si un intento de pago secundario es confirmado como 'pagado' por la pasarela cuando
-- el registro principal de pagos ya fue pagado con otra transacción, se marca el intento con
-- 'alerta_doble_cobro' en su payload_respuesta, se emite un warning y la RPC retorna 'alerta_doble_cobro'
-- para que el backend registre la alerta y permita la gestión de reembolso manual (HU41/HU42).
--
-- REVERSIÓN (DOWN):
--   Para revertir a la versión previa de la función, ejecutar:
--   CREATE OR REPLACE FUNCTION public.sincronizar_intento_pago_hu21(...) sin la rama de doble cobro
--   (ver definición en 20261029000000_hu21_estado_pago_megapagos.sql).
-- ================================================================================================

begin;

create or replace function public.sincronizar_intento_pago_hu21(
  p_intento_id uuid,
  p_estado text,
  p_payload jsonb
) returns text
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_intento pagos_intentos%rowtype;
  v_pago pagos%rowtype;
begin
  if p_estado not in ('pendiente', 'pagado', 'fallido', 'reembolsado') then
    raise exception 'Estado de pago no válido: %', p_estado using errcode = 'ES400';
  end if;

  select * into v_intento from pagos_intentos where id = p_intento_id;
  if not found then
    raise exception 'Intento de pago inexistente' using errcode = 'ES404';
  end if;
  select * into v_pago from pagos where id = v_intento.pago_id for update;

  update pagos_intentos
     set estado = p_estado,
         payload_respuesta = coalesce(payload_respuesta, '{}'::jsonb) || jsonb_build_object('verificacion', p_payload),
         updated_at = now()
   where id = p_intento_id;

  if p_estado = 'pagado' and v_pago.estado <> 'pagado' then
    update pagos set estado = 'pagado', transaccion_id = v_intento.transaccion_id, metodo_pago = v_intento.metodo_pago,
                     payload_respuesta = p_payload, updated_at = now()
     where id = v_pago.id;
    update servicios set estado_pago = 'pagado' where id = v_pago.servicio_id;
    return 'pagado';
  elsif p_estado = 'pagado' and v_pago.estado = 'pagado' and v_pago.transaccion_id is distinct from v_intento.transaccion_id then
    -- Alerta de doble cobro persistente a nivel de base de datos
    update pagos_intentos
       set payload_respuesta = coalesce(payload_respuesta, '{}'::jsonb) || jsonb_build_object(
             'alerta_doble_cobro', true,
             'transaccion_pagada_original', v_pago.transaccion_id,
             'detectado_en', now()
           )
     where id = p_intento_id;
    raise warning 'ALERTA_DOBLE_COBRO: Intento % (tx %) pagado cuando el pago % ya fue pagado con tx %',
      p_intento_id, v_intento.transaccion_id, v_pago.id, v_pago.transaccion_id;
    return 'alerta_doble_cobro';
  elsif p_estado = 'reembolsado' and v_pago.transaccion_id = v_intento.transaccion_id then
    update pagos set estado = 'reembolsado', payload_respuesta = p_payload, updated_at = now() where id = v_pago.id;
    update servicios set estado_pago = 'reembolsado' where id = v_pago.servicio_id;
    return 'reembolsado';
  elsif p_estado = 'fallido' and v_pago.estado = 'pendiente'
        and not exists (select 1 from pagos_intentos i
                         where i.pago_id = v_pago.id and i.estado in ('pendiente', 'pagado')) then
    update pagos set estado = 'fallido', payload_respuesta = p_payload, updated_at = now() where id = v_pago.id;
    update servicios set estado_pago = 'fallido' where id = v_pago.servicio_id and estado_pago = 'pendiente';
    return 'fallido';
  end if;

  return (select estado from pagos where id = v_pago.id);
end $function$;

revoke all on function public.sincronizar_intento_pago_hu21(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.sincronizar_intento_pago_hu21(uuid, text, jsonb) to service_role;

commit;

