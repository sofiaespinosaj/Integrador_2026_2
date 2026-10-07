-- ============================================================
-- HU09 · MIGRACIÓN 3 de 4 · candado en servicios   (NO EJECUTADA — la ejecuta Sofía, DE ÚLTIMA)
--
-- Se ejecuta cuando el backend nuevo ya está desplegado (si no, nadie podría cambiar el estado salvo cancelar).
-- Qué hace: ningún usuario de la app (es_usuario_app(): authenticated y anon), INCLUIDO el admin, puede
--   · al ACTUALIZAR (proteger_campos_servicio, BEFORE UPDATE): cambiar estado, conductor_id, cancelado_at ni cancelado_por;
--   · al INSERTAR (función y trigger nuevos, BEFORE INSERT): crear un servicio con estado distinto de «solicitado» ni con
--     conductor_id, cancelado_at o cancelado_por (hoy ninguna política de INSERT lo impide: ver design.md §2.4).
-- El bloque viejo de proteger_campos_servicio se deja LITERAL y primero (mismos mensajes para HU06/HU28). Lo que SÍ sigue:
--   · cancelar_servicio(uuid) y cambiar_estado_servicio(...) son SECURITY DEFINER (dueño postgres): dentro de ellas
--     current_user = postgres, es_usuario_app() da falso y el candado no actúa. No hace falta ninguna marca.
--   · El backend con la llave de servicio (current_user = service_role): crea servicios y los cancela como siempre.
--   · El resto de columnas (indicaciones_acceso, kilometraje_reportado…) con las mismas políticas de hoy.
-- Guardia: se detiene si proteger_campos_servicio NO es la definición que vimos el 2026-10-07 (md5 del cuerpo).
-- Aviso obligatorio al equipo: HU08 (aceptar/asignar), HU15 y HU22 deben pasar por el motor.
-- proteger_campos_servicio sigue siendo SECURITY INVOKER y con search_path = public, como en la definición original
-- (la regla de pg_temp es para las SECURITY DEFINER; aquí no aplica).
-- Verificación: M3-verificar.sql (incluye una prueba BEGIN…ROLLBACK) · Reversa: M3-reversa.sql
-- ============================================================
begin;

do $$
declare
  v_md5 text;
begin
  if to_regprocedure('public.cambiar_estado_servicio(uuid, estado_servicio, estado_servicio, uuid, text, text, uuid)') is null then
    raise exception 'Ejecuta primero la migración 2 (no existe cambiar_estado_servicio)';
  end if;
  -- Si es_usuario_app() fuera SECURITY DEFINER daría siempre falso y el candado no funcionaría.
  if (select p.prosecdef from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'es_usuario_app') then
    raise exception 'es_usuario_app() es SECURITY DEFINER: el candado no funcionaría';
  end if;
  -- proteger_campos_servicio debe ser SECURITY INVOKER (current_user = quien ejecuta el UPDATE).
  if (select p.prosecdef from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'proteger_campos_servicio') then
    raise exception 'proteger_campos_servicio es SECURITY DEFINER: el candado no funcionaría';
  end if;
  -- md5 del cuerpo SIN los \r: lo que se pega desde Windows entra con CRLF y no debe cambiar el resultado.
  select md5(replace(p.prosrc, E'\r', '')) into v_md5
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'proteger_campos_servicio';
  -- original (2026-10-07) o ya aplicada esta migración (se puede repetir)
  if v_md5 is null or v_md5 not in ('d9bb23c507dbe5e5783f2630c928eec1', '2caa074a6ec7817238cc5c8691b6939e') then
    raise exception 'proteger_campos_servicio no es la definición esperada (md5 %): no se continúa', v_md5;
  end if;
end $$;

create or replace function public.proteger_campos_servicio()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if es_usuario_app() and not es_admin() then
    if new.precio        is distinct from old.precio
    or new.cliente_id    is distinct from old.cliente_id
    or new.vehiculo_id   is distinct from old.vehiculo_id
    or new.tipo_lavado_id is distinct from old.tipo_lavado_id
    or new.cobro_desplazamiento is distinct from old.cobro_desplazamiento
    or new.estado = 'cancelado' then
      raise exception 'Cambio no permitido (para cancelar usa cancelar_servicio)';
    end if;
  end if;
  -- HU09: el estado y quién atiende los cambia solo el motor, también para el admin.
  if es_usuario_app() then
    if new.estado        is distinct from old.estado
    or new.conductor_id  is distinct from old.conductor_id
    or new.cancelado_at  is distinct from old.cancelado_at
    or new.cancelado_por is distinct from old.cancelado_por then
      raise exception 'Cambio no permitido (el estado y el conductor los cambia el sistema)';
    end if;
  end if;
  return new;
end $function$;

-- Alta: un trigger NUEVO y aparte (no se toca la definición de servicios_proteger, que es solo BEFORE UPDATE).
-- Un BEFORE INSERT se evalúa antes del WITH CHECK de RLS, así que también frena al admin (admin_todo es ALL).
create or replace function public.proteger_alta_servicio()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if es_usuario_app() then
    if new.estado is distinct from 'solicitado'
    or new.conductor_id  is not null
    or new.cancelado_at  is not null
    or new.cancelado_por is not null then
      raise exception 'Cambio no permitido (el estado y el conductor los cambia el sistema)';
    end if;
  end if;
  return new;
end $function$;

drop trigger if exists servicios_proteger_alta on public.servicios;
create trigger servicios_proteger_alta
  before insert on public.servicios
  for each row execute function public.proteger_alta_servicio();

commit;
