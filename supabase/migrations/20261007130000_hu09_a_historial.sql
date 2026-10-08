-- ============================================================
-- HU09 · MIGRACIÓN 1 de 4 · historial_estados   (NO EJECUTADA — la ejecuta Sofía)
--
-- Qué hace (todo compatible hacia atrás):
--   1. Tres columnas NULABLES en historial_estados: actor (uuid, SIN FK a auth.users), rol y motivo.
--      `actor` puede quedar nulo también cuando el rol es «sistema» (no tiene uuid).
--   2. registrar_cambio_estado(): la hora pasa a clock_timestamp() y lee actor/rol/motivo de variables
--      de transacción SOLO si el motor las fijó para ESTE servicio. Sin variables se comporta como hoy.
--      search_path = public, pg_temp (como anonimizar_cuenta).
--   3. Quita INSERT/UPDATE/DELETE/TRUNCATE de authenticated y anon sobre historial_estados.
--   4. Reemplaza admin_todo (ALL) por una política solo de SELECT para admin.
-- Qué NO toca: servicios, cancelar_servicio, FKs entre tablas públicas, el SELECT de anon.
-- Guardia: se detiene si registrar_cambio_estado NO es la definición que vimos el 2026-10-07 (md5 del cuerpo).
-- Verificación: M1-verificar.sql · Reversa: M1-reversa.sql
-- ============================================================
begin;

do $$
declare
  v_md5 text;
begin
  if to_regclass('public.historial_estados') is null then
    raise exception 'No existe public.historial_estados: no se continúa';
  end if;
  -- md5 del cuerpo SIN los \r: lo que se pega desde Windows entra con CRLF y no debe cambiar el resultado.
  select md5(replace(p.prosrc, E'\r', '')) into v_md5
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'registrar_cambio_estado';
  -- original (2026-10-07) o ya aplicada esta migración (se puede repetir)
  if v_md5 is null or v_md5 not in ('0c1e4d77789977d19174e60fb2f1dabc', 'ed8f36533213c11908874af4a9f42170') then
    raise exception 'registrar_cambio_estado no es la definición esperada (md5 %): no se continúa', v_md5;
  end if;
end $$;

-- 1. Columnas nulables ---------------------------------------------------------
alter table public.historial_estados
  add column if not exists actor  uuid,
  add column if not exists rol    text,
  add column if not exists motivo text;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.historial_estados'::regclass and conname = 'historial_estados_rol_check') then
    alter table public.historial_estados add constraint historial_estados_rol_check
      check (rol is null or rol in ('cliente', 'conductor', 'admin', 'sistema'));
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.historial_estados'::regclass and conname = 'historial_estados_motivo_check') then
    alter table public.historial_estados add constraint historial_estados_motivo_check
      check (motivo is null or char_length(motivo) <= 500);
  end if;
end $$;

-- 2. Trigger: hora con clock_timestamp() y actor/rol/motivo del motor ---------------
-- Sigue siendo SECURITY DEFINER (dueño postgres). Las variables motor.* solo las fija
-- cambiar_estado_servicio (migración 2) con set_config(..., true): valen solo dentro de esa
-- transacción y ninguna función pública las fija (verificado el 2026-10-07).
-- Con rol «sistema» el actor llega vacío y queda NULL en la fila.
create or replace function public.registrar_cambio_estado()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_actor  uuid;
  v_rol    text;
  v_motivo text;
begin
  if tg_op = 'INSERT' or new.estado is distinct from old.estado then
    if nullif(current_setting('motor.servicio', true), '') = new.id::text then
      v_actor  := nullif(current_setting('motor.actor', true), '')::uuid;
      v_rol    := nullif(current_setting('motor.rol', true), '');
      v_motivo := nullif(current_setting('motor.motivo', true), '');
    end if;
    insert into historial_estados (servicio_id, estado, cambiado_por, created_at, actor, rol, motivo)
    values (new.id, new.estado, auth.uid(), clock_timestamp(), v_actor, v_rol, v_motivo);
  end if;
  return new;
end $function$;

-- 3. Historial inmutable para la app --------------------------------------------
revoke insert, update, delete, truncate on table public.historial_estados from authenticated, anon;

-- 4. admin_todo (ALL) → solo lectura para admin ----------------------------------
drop policy if exists admin_todo on public.historial_estados;
drop policy if exists admin_ve_historial on public.historial_estados;
create policy admin_ve_historial on public.historial_estados
  for select to authenticated using (es_admin());

commit;
