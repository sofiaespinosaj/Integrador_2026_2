-- ============================================================
-- HU21 · Pago anticipado con Megapagos (PSE y Bre-B)   (APLICADA el 2026-10-29 en la base del equipo.
-- Cualquier cambio nuevo va en una migración NUEVA, no aquí.)
--
-- Parte del esquema REAL (no versionado; ver specs/HU33-eliminacion-cuenta/diagnostico.md §47): public.pagos ya existe
-- (monto numeric NOT NULL, concepto, estado del enum estado_pago, referencia_pasarela…). No crea pagos: si no existe, aborta.
--
-- Qué hace:
--   1. public.servicios.estado_pago varchar(30) NOT NULL DEFAULT 'pendiente', CHECK de 4 estados
--      (pendiente | pagado | fallido | reembolsado). Las filas existentes quedan en 'pendiente' (no se inventa ningún pago):
--      el cron de asignación solo ofrece servicios 'solicitado' + 'pagado'; los servicios ya en curso no pasan por el cron.
--   2. public.pagos: columnas de Megapagos (metodo_pago, transaccion_id, payload_respuesta, pasarela) si faltan, y pagos.estado
--      pasa del enum estado_pago a varchar(30) con CHECK de los 4 estados. Aborta si hay un valor que no sabe traducir.
--      Un solo pago de concepto 'servicio' por servicio (índice único parcial).
--   3. public.pagos_intentos: un registro por cada transacción creada en Megapagos (auditable; ninguno se sobrescribe).
--   4. Funciones SECURITY DEFINER, EXECUTE solo service_role:
--        registrar_intento_pago_hu21(...)  crea/actualiza el pago y agrega el intento, en una transacción.
--        sincronizar_intento_pago_hu21(...) aplica el estado que respondió Megapagos al intento, al pago y al servicio.
--   5. Candado: ningún usuario de la app (es_usuario_app()) puede escribir servicios.estado_pago (trigger propio de HU21,
--      no toca proteger_campos_servicio de HU09).
--   6. Al cancelar un servicio, su pago de concepto 'servicio' pendiente pasa a 'fallido' (así HU33 no bloquea la eliminación
--      de la cuenta por PAGO_PENDIENTE de un servicio que ya no se va a pagar).
--   7. RLS: el cliente lee los pagos de sus servicios; el admin, todos. Nadie de la app inserta ni actualiza.
--
-- Verificación: specs/HU21-pagos-megapagos/sql/verificar.sql (BEGIN … ROLLBACK).
--
-- REVERSIÓN (DOWN) — en una transacción:
-- begin;
-- drop trigger if exists servicios_cancelado_anula_pago_hu21 on public.servicios;
-- drop function if exists public.anular_pago_servicio_cancelado_hu21();
-- drop trigger if exists servicios_proteger_estado_pago on public.servicios;
-- drop function if exists public.proteger_estado_pago_servicio();
-- drop function if exists public.sincronizar_intento_pago_hu21(uuid, text, jsonb);
-- drop function if exists public.registrar_intento_pago_hu21(uuid, numeric, text, text, text, uuid, text, jsonb, timestamptz);
-- drop table if exists public.pagos_intentos;
-- drop policy if exists pagos_cliente_select_hu21 on public.pagos;
-- drop policy if exists pagos_admin_select_hu21 on public.pagos;
-- drop index if exists public.pagos_servicio_concepto_servicio_uq;
-- drop index if exists public.idx_pagos_transaccion_id;
-- drop index if exists public.idx_servicios_asignacion_pago;
-- alter table public.pagos drop constraint if exists pagos_estado_check;
-- -- Solo si todos los valores actuales son etiquetas del enum (pagado/fallido/reembolsado no lo son: revisar antes).
-- alter table public.pagos alter column estado drop default;
-- alter table public.pagos alter column estado type estado_pago using estado::estado_pago;
-- alter table public.pagos alter column estado set default 'pendiente';
-- -- Columnas que agregó esta migración (las marca con el comentario 'HU21'):
-- --   select column_name from information_schema.columns c join pg_description d ... ; en la práctica:
-- do $$ declare r record; begin
--   for r in select a.attname from pg_attribute a join pg_description d on d.objoid = a.attrelid and d.objsubid = a.attnum
--             where a.attrelid = 'public.pagos'::regclass and d.description = 'HU21' loop
--     execute format('alter table public.pagos drop column %I', r.attname);
--   end loop; end $$;
-- alter table public.servicios drop constraint if exists servicios_estado_pago_check;
-- alter table public.servicios drop column if exists estado_pago;
-- commit;
-- (RLS de pagos se deja activa: activarla solo restringe.)
-- ============================================================
begin;

-- 0. Precondiciones: si algo no es como se espera, no se aplica nada.
do $$
declare
  v_tipo_estado text;
  v_tipo_concepto text;
  v_desconocidos text;
begin
  if to_regclass('public.pagos') is null then
    raise exception 'HU21: no existe public.pagos (el esquema base debe tenerla). No se aplicó nada.';
  end if;
  if to_regclass('public.servicios') is null then
    raise exception 'HU21: no existe public.servicios. No se aplicó nada.';
  end if;
  if to_regprocedure('public.es_usuario_app()') is null or to_regprocedure('public.es_admin()') is null then
    raise exception 'HU21: faltan es_usuario_app() o es_admin(). No se aplicó nada.';
  end if;
  -- Igual que HU09: si es_usuario_app() fuera SECURITY DEFINER daría siempre falso y el candado no funcionaría.
  if (select p.prosecdef from pg_proc p where p.oid = 'public.es_usuario_app()'::regprocedure) then
    raise exception 'HU21: es_usuario_app() es SECURITY DEFINER; el candado de estado_pago no funcionaría.';
  end if;

  select format_type(a.atttypid, a.atttypmod) into v_tipo_estado
    from pg_attribute a where a.attrelid = 'public.pagos'::regclass and a.attname = 'estado' and not a.attisdropped;
  if v_tipo_estado is null then
    raise exception 'HU21: public.pagos no tiene la columna estado. No se aplicó nada.';
  end if;
  if v_tipo_estado not in ('estado_pago', 'character varying(30)') then
    raise exception 'HU21: pagos.estado es de tipo % (se esperaba estado_pago o varchar(30)). No se aplicó nada.', v_tipo_estado;
  end if;

  -- concepto 'servicio' debe ser un valor válido (si concepto es enum, la etiqueta debe existir).
  select format_type(a.atttypid, a.atttypmod) into v_tipo_concepto
    from pg_attribute a where a.attrelid = 'public.pagos'::regclass and a.attname = 'concepto' and not a.attisdropped;
  if v_tipo_concepto is null then
    raise exception 'HU21: public.pagos no tiene la columna concepto. No se aplicó nada.';
  end if;
  if exists (select 1 from pg_type t where t.typname = v_tipo_concepto and t.typtype = 'e')
     and not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                      where t.typname = v_tipo_concepto and e.enumlabel = 'servicio') then
    raise exception 'HU21: el enum % de pagos.concepto no tiene la etiqueta servicio. No se aplicó nada.', v_tipo_concepto;
  end if;

  -- Solo se traducen valores conocidos; cualquier otro detiene la migración (no se pierde ningún estado).
  select string_agg(distinct estado::text, ', ') into v_desconocidos
    from public.pagos
   where estado::text not in ('pendiente', 'pagado', 'fallido', 'reembolsado',
                              'aprobado', 'completado', 'rechazado', 'rechazada');
  if v_desconocidos is not null then
    raise exception 'HU21: pagos tiene estados que no se saben traducir: %. No se aplicó nada.', v_desconocidos;
  end if;

  -- Un solo pago de concepto servicio por servicio.
  if exists (select 1 from public.pagos where concepto::text = 'servicio' group by servicio_id having count(*) > 1) then
    raise exception 'HU21: hay servicios con más de un pago de concepto servicio. No se aplicó nada.';
  end if;
end $$;

-- 1. servicios.estado_pago ------------------------------------------------------
alter table public.servicios
  add column if not exists estado_pago varchar(30) not null default 'pendiente';

alter table public.servicios drop constraint if exists servicios_estado_pago_check;
alter table public.servicios
  add constraint servicios_estado_pago_check
  check (estado_pago in ('pendiente', 'pagado', 'fallido', 'reembolsado'));

-- Cron de asignación: estado = 'solicitado' and estado_pago = 'pagado' en una ventana de fecha_hora_recogida.
create index if not exists idx_servicios_asignacion_pago
  on public.servicios(estado_pago, fecha_hora_recogida)
  where estado = 'solicitado';

-- 2. pagos ------------------------------------------------------------------------
-- Columnas de Megapagos: solo se agregan las que faltan y se marcan con el comentario 'HU21' (lo usa la reversión).
do $$
declare
  c record;
begin
  for c in
    select * from (values
      ('metodo_pago',       'varchar(10)'),
      ('transaccion_id',    'text'),
      ('payload_respuesta', 'jsonb'),
      ('pasarela',          'varchar(50) not null default ''megapagos''')
    ) as v(nombre, definicion)
  loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'pagos' and column_name = c.nombre) then
      execute format('alter table public.pagos add column %I %s', c.nombre, c.definicion);
      execute format('comment on column public.pagos.%I is %L', c.nombre, 'HU21');
    end if;
  end loop;
end $$;

alter table public.pagos drop constraint if exists pagos_metodo_pago_check;
alter table public.pagos
  add constraint pagos_metodo_pago_check check (metodo_pago is null or metodo_pago in ('pse', 'breb'));

-- estado: enum estado_pago → varchar(30). Sin capturar errores: si una vista o política depende de la columna, falla aquí
-- y la transacción entera se revierte.
alter table public.pagos alter column estado drop default;
alter table public.pagos alter column estado type varchar(30) using (
  case estado::text
    when 'aprobado'   then 'pagado'
    when 'completado' then 'pagado'
    when 'rechazado'  then 'fallido'
    when 'rechazada'  then 'fallido'
    else estado::text
  end
);
alter table public.pagos alter column estado set default 'pendiente';

alter table public.pagos drop constraint if exists pagos_estado_check;
alter table public.pagos
  add constraint pagos_estado_check
  check (estado in ('pendiente', 'pagado', 'fallido', 'reembolsado'));

create unique index if not exists pagos_servicio_concepto_servicio_uq
  on public.pagos(servicio_id) where concepto = 'servicio';
create index if not exists idx_pagos_transaccion_id
  on public.pagos(transaccion_id) where transaccion_id is not null;

-- 3. pagos_intentos ---------------------------------------------------------------
create table if not exists public.pagos_intentos (
  id uuid primary key default gen_random_uuid(),
  pago_id uuid not null references public.pagos(id) on delete cascade,
  metodo_pago varchar(10) not null check (metodo_pago in ('pse', 'breb')),
  id_request text unique,
  idempotency_key uuid not null unique,
  transaccion_id text not null,
  estado varchar(30) not null default 'pendiente'
    check (estado in ('pendiente', 'pagado', 'fallido', 'reembolsado')),
  -- Respuesta de la pasarela (URL de PSE, llave/QR de Bre-B, verificaciones). Sin datos personales del pagador.
  payload_respuesta jsonb,
  expira_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_pagos_intentos_pago on public.pagos_intentos(pago_id);
create index if not exists idx_pagos_intentos_pendientes on public.pagos_intentos(created_at) where estado = 'pendiente';

-- Solo el backend (service_role) la lee y escribe.
alter table public.pagos_intentos enable row level security;
revoke all on table public.pagos_intentos from anon, authenticated;

-- 4. Funciones ---------------------------------------------------------------------
-- Crea el pago de concepto 'servicio' si no existe (o lo devuelve a 'pendiente' si había fallado) y agrega el intento.
-- ES409 si el pago ya estaba pagado o reembolsado.
create or replace function public.registrar_intento_pago_hu21(
  p_servicio_id uuid,
  p_monto numeric,
  p_metodo text,
  p_referencia text,
  p_id_request text,
  p_idempotency_key uuid,
  p_transaccion_id text,
  p_payload jsonb,
  p_expira_en timestamptz
) returns uuid
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_pago_id uuid;
  v_estado text;
  v_intento_id uuid;
begin
  if p_servicio_id is null or p_metodo is null or p_transaccion_id is null or p_idempotency_key is null then
    raise exception 'Faltan parámetros' using errcode = 'ES500';
  end if;

  select p.id, p.estado into v_pago_id, v_estado
    from pagos p where p.servicio_id = p_servicio_id and p.concepto = 'servicio'
    for update;

  if v_pago_id is null then
    insert into pagos (servicio_id, concepto, monto, estado, pasarela, metodo_pago, referencia_pasarela, transaccion_id)
    values (p_servicio_id, 'servicio', p_monto, 'pendiente', 'megapagos', p_metodo, p_referencia, p_transaccion_id)
    returning id into v_pago_id;
  elsif v_estado in ('pagado', 'reembolsado') then
    raise exception 'El pago ya está %', v_estado using errcode = 'ES409';
  else
    update pagos
       set estado = 'pendiente', metodo_pago = p_metodo, referencia_pasarela = p_referencia,
           transaccion_id = p_transaccion_id, monto = p_monto, updated_at = now()
     where id = v_pago_id;
  end if;

  insert into pagos_intentos (pago_id, metodo_pago, id_request, idempotency_key, transaccion_id, payload_respuesta, expira_en)
  values (v_pago_id, p_metodo, p_id_request, p_idempotency_key, p_transaccion_id, p_payload, p_expira_en)
  returning id into v_intento_id;

  update servicios set estado_pago = 'pendiente' where id = p_servicio_id and estado_pago <> 'pendiente';

  return v_intento_id;
end $function$;

-- Aplica el estado de un intento. 'pagado' gana siempre (el pago y el servicio quedan pagados con el id de esa transacción).
-- 'fallido' solo marca el pago y el servicio cuando ya no queda ningún intento pendiente ni pagado.
-- Devuelve el estado resultante del pago.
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

revoke all on function public.registrar_intento_pago_hu21(uuid, numeric, text, text, text, uuid, text, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function public.registrar_intento_pago_hu21(uuid, numeric, text, text, text, uuid, text, jsonb, timestamptz)
  to service_role;
revoke all on function public.sincronizar_intento_pago_hu21(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.sincronizar_intento_pago_hu21(uuid, text, jsonb) to service_role;

-- 5. Candado de estado_pago -------------------------------------------------------------
-- SECURITY INVOKER: current_user es quien escribe. El backend (service_role) y las funciones SECURITY DEFINER pasan.
create or replace function public.proteger_estado_pago_servicio()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if es_usuario_app() then
    if tg_op = 'INSERT' and new.estado_pago is distinct from 'pendiente' then
      raise exception 'Cambio no permitido (el estado del pago lo cambia el sistema)';
    end if;
    if tg_op = 'UPDATE' and new.estado_pago is distinct from old.estado_pago then
      raise exception 'Cambio no permitido (el estado del pago lo cambia el sistema)';
    end if;
  end if;
  return new;
end $function$;

drop trigger if exists servicios_proteger_estado_pago on public.servicios;
create trigger servicios_proteger_estado_pago
  before insert or update on public.servicios
  for each row execute function public.proteger_estado_pago_servicio();

-- 6. Servicio cancelado → su pago pendiente de concepto servicio queda fallido ---------------------
create or replace function public.anular_pago_servicio_cancelado_hu21()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
begin
  update pagos_intentos i set estado = 'fallido', updated_at = now()
    from pagos p
   where i.pago_id = p.id and p.servicio_id = new.id and p.concepto = 'servicio' and i.estado = 'pendiente';
  update pagos set estado = 'fallido', updated_at = now()
   where servicio_id = new.id and concepto = 'servicio' and estado = 'pendiente';
  return null;
end $function$;

revoke all on function public.anular_pago_servicio_cancelado_hu21() from public, anon, authenticated;

drop trigger if exists servicios_cancelado_anula_pago_hu21 on public.servicios;
create trigger servicios_cancelado_anula_pago_hu21
  after update of estado on public.servicios
  for each row
  when (new.estado = 'cancelado' and old.estado is distinct from new.estado)
  execute function public.anular_pago_servicio_cancelado_hu21();

-- 7. RLS de pagos ------------------------------------------------------------------------
alter table public.pagos enable row level security;

drop policy if exists pagos_cliente_select_hu21 on public.pagos;
create policy pagos_cliente_select_hu21 on public.pagos
  for select to authenticated using (
    exists (
      select 1 from public.servicios s
      join public.clientes c on c.id = s.cliente_id
      where s.id = pagos.servicio_id
        and c.user_id = auth.uid()
    )
  );

drop policy if exists pagos_admin_select_hu21 on public.pagos;
create policy pagos_admin_select_hu21 on public.pagos
  for select to authenticated using ((select public.es_admin()));

-- INSERT / UPDATE / DELETE en pagos: sin políticas → solo el backend con service_role.

commit;
