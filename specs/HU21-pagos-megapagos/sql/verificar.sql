-- ============================================================
-- HU21 · Verificación de la migración 20261029000000_hu21_estado_pago_megapagos.sql
-- Se corre DESPUÉS de aplicarla. Todo va dentro de BEGIN … ROLLBACK: no deja nada escrito.
-- Necesita un servicio en 'solicitado' SIN pago de concepto servicio: se toma el más reciente que cumpla.
-- Cada bloque termina en 'OK …' o lanza una excepción con lo que falló.
-- ============================================================
begin;

-- 1. Esquema resultante
do $$
begin
  if (select format_type(atttypid, atttypmod) from pg_attribute
       where attrelid = 'public.servicios'::regclass and attname = 'estado_pago') <> 'character varying(30)' then
    raise exception 'servicios.estado_pago no es varchar(30)';
  end if;
  if (select format_type(atttypid, atttypmod) from pg_attribute
       where attrelid = 'public.pagos'::regclass and attname = 'estado') <> 'character varying(30)' then
    raise exception 'pagos.estado no es varchar(30)';
  end if;
  if to_regclass('public.pagos_intentos') is null then raise exception 'falta pagos_intentos'; end if;
  if to_regclass('public.pagos_servicio_concepto_servicio_uq') is null then raise exception 'falta el índice único de pagos'; end if;
  if not exists (select 1 from pg_trigger where tgname = 'servicios_proteger_estado_pago') then
    raise exception 'falta el trigger servicios_proteger_estado_pago';
  end if;
  if has_function_privilege('authenticated', 'public.sincronizar_intento_pago_hu21(uuid, text, jsonb)', 'execute') then
    raise exception 'authenticated puede ejecutar sincronizar_intento_pago_hu21';
  end if;
  raise notice 'OK esquema';
end $$;

-- 2. Flujo: registrar intento → sincronizar pagado (como service_role, igual que el backend)
set local role service_role;
do $$
declare
  v_servicio uuid;
  v_intento uuid;
  v_estado text;
begin
  select s.id into v_servicio from public.servicios s
   where s.estado = 'solicitado'
     and not exists (select 1 from public.pagos p where p.servicio_id = s.id and p.concepto = 'servicio')
   order by s.created_at desc limit 1;
  if v_servicio is null then raise exception 'no hay servicios en solicitado sin pago para probar (crea uno desde la app sin pagarlo)'; end if;

  v_intento := public.registrar_intento_pago_hu21(v_servicio, 1000, 'pse', 'LAVA-PRUEBA', 'REQPRUEBA01',
                                                  gen_random_uuid(), 'TX-PRUEBA-1', '{}'::jsonb, now() + interval '1 hour');
  if (select estado_pago from public.servicios where id = v_servicio) <> 'pendiente' then
    raise exception 'tras registrar, el servicio no quedó pendiente';
  end if;

  v_estado := public.sincronizar_intento_pago_hu21(v_intento, 'pagado', '{"codigo":1}'::jsonb);
  if v_estado <> 'pagado' or (select estado_pago from public.servicios where id = v_servicio) <> 'pagado' then
    raise exception 'la sincronización a pagado no llegó al servicio';
  end if;
  if (select transaccion_id from public.pagos where servicio_id = v_servicio and concepto = 'servicio') <> 'TX-PRUEBA-1' then
    raise exception 'el pago no registró el id de transacción';
  end if;

  begin
    perform public.registrar_intento_pago_hu21(v_servicio, 1000, 'breb', 'LAVA-PRUEBA', null,
                                               gen_random_uuid(), 'TX-PRUEBA-2', '{}'::jsonb, null);
    raise exception 'permitió un intento nuevo sobre un pago ya pagado';
  exception when sqlstate 'ES409' then null;
  end;

  -- 2.1 Alerta de doble cobro: intento concurrente pagado cuando el pago principal ya estaba pagado
  insert into public.pagos_intentos (pago_id, monto, metodo_pago, referencia, idempotency_key, transaccion_id, estado)
  values (
    (select id from public.pagos where servicio_id = v_servicio and concepto = 'servicio'),
    1000, 'breb', 'LAVA-PRUEBA', gen_random_uuid(), 'TX-PRUEBA-CONCURRENTE', 'pendiente'
  ) returning id into v_intento;

  v_estado := public.sincronizar_intento_pago_hu21(v_intento, 'pagado', '{"codigo":1}'::jsonb);
  if v_estado <> 'alerta_doble_cobro' then
    raise exception 'segundo intento pagado no retorno alerta_doble_cobro (retorno: %)', v_estado;
  end if;
  if not ((select payload_respuesta->>'alerta_doble_cobro' from public.pagos_intentos where id = v_intento) = 'true') then
    raise exception 'el intento secundario no guardó la marca alerta_doble_cobro';
  end if;

  raise notice 'OK flujo de pago y alerta doble cobro';
end $$;
reset role;

-- 3. Candado: un usuario de la app no puede escribir estado_pago
do $$
declare
  v_servicio uuid;
begin
  select id into v_servicio from public.servicios where estado = 'solicitado' order by created_at desc limit 1;
  perform set_config('role', 'authenticated', true);
  begin
    update public.servicios set estado_pago = 'fallido' where id = v_servicio;
    -- Si RLS oculta la fila, el UPDATE no toca nada: también es aceptable (no cambió).
    if found then raise exception 'authenticated pudo cambiar estado_pago'; end if;
  exception when raise_exception then
    if sqlerrm not like 'Cambio no permitido%' then raise; end if;
  end;
  perform set_config('role', 'postgres', true);
  raise notice 'OK candado';
end $$;

rollback;
