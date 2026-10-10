-- ============================================================
-- HU29 · MIGRACIÓN 1 de 3 · parámetros de cancelación y monto cobrado   (NO EJECUTADA — la ejecuta Sofía)
-- ENTREGA E1. Compatible hacia atrás: nada llama todavía a lo que crea y la app actual no lo ve.
--
--   1. Tabla parametros_cancelacion: UNA sola fila con el umbral (minutos) y la tarifa de desplazamiento.
--      · umbral_minutos: 120 (el valor del backlog v2; se cambia con un UPDATE, sin migración).
--      · tarifa_desplazamiento: NULL = SIN DEFINIR. La cifra la define Credilondon: aquí NO se inventa ninguna.
--        CHECK (> 0) o NULL: una tarifa 0 haría ambiguo qué significa «con cobro».
--      · RLS activa SIN políticas; solo service_role puede leerla (la leen las funciones de la migración 2).
--   2. Columna servicios.monto_cobro_desplazamiento (numeric, NULL): el MONTO cobrado en el instante de cancelar
--      (un cambio posterior de tarifa no altera lo ya cobrado). cobro_desplazamiento (boolean) se conserva.
--      CHECK: monto nulo o > 0; y solo con cobro_desplazamiento = true.
--   3. Trigger NUEVO y aparte servicios_proteger_monto (función proteger_monto_cobro): ningún usuario de la app
--      (es_usuario_app(): authenticated y anon, ADMIN INCLUIDO) crea ni cambia esa columna por la API. Hace falta
--      porque proteger_campos_servicio no la conoce y el conductor tiene una política de UPDATE sobre sus servicios.
--      NO se modifica proteger_campos_servicio ni ningún otro objeto compartido.
-- Quien escribe el monto es cancelar_servicio_cliente (SECURITY DEFINER, dueño postgres: es_usuario_app() da falso).
-- Para cambiar la tarifa o el umbral (lo hace Sofía, en el editor SQL, con permiso de postgres):
--   update public.parametros_cancelacion set tarifa_desplazamiento = <valor > 0>, updated_at = now();
--   update public.parametros_cancelacion set umbral_minutos = <valor > 0>, updated_at = now();
-- Verificación: sql/M1-verificar.sql · Reversa: sql/M1-reversa.sql (en specs/HU29-cancelacion-cobro)
-- ============================================================
begin;

do $$
begin
  if to_regclass('public.servicios') is null then
    raise exception 'No existe public.servicios: no se continúa';
  end if;
  -- cobro_desplazamiento debe seguir siendo boolean (se conserva tal cual).
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'servicios'
                    and column_name = 'cobro_desplazamiento' and data_type = 'boolean') then
    raise exception 'servicios.cobro_desplazamiento no es boolean: no se continúa';
  end if;
  if to_regprocedure('public.es_usuario_app()') is null then
    raise exception 'No existe es_usuario_app(): no se continúa';
  end if;
  -- es_usuario_app() debe ser SECURITY INVOKER (si fuera DEFINER daría siempre falso y el trigger no protegería).
  if (select p.prosecdef from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'es_usuario_app') then
    raise exception 'es_usuario_app() es SECURITY DEFINER: el trigger no protegería';
  end if;
end $$;

-- 1. Parámetros (una sola fila) ---------------------------------------------------
create table if not exists public.parametros_cancelacion (
  id                    boolean     primary key default true check (id),   -- fila única: solo puede existir id = true
  umbral_minutos        integer     not null check (umbral_minutos > 0),
  tarifa_desplazamiento numeric     check (tarifa_desplazamiento > 0),     -- NULL = sin definir
  updated_at            timestamptz not null default now()
);
alter table public.parametros_cancelacion enable row level security;       -- sin políticas: solo service_role
revoke all on table public.parametros_cancelacion from public, anon, authenticated;
grant select on table public.parametros_cancelacion to service_role;

insert into public.parametros_cancelacion (id, umbral_minutos) values (true, 120)
on conflict (id) do nothing;

-- 2. Monto cobrado en el servicio ----------------------------------------------------
alter table public.servicios add column if not exists monto_cobro_desplazamiento numeric;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.servicios'::regclass and conname = 'servicios_monto_cobro_positivo') then
    alter table public.servicios add constraint servicios_monto_cobro_positivo
      check (monto_cobro_desplazamiento is null or monto_cobro_desplazamiento > 0);
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.servicios'::regclass and conname = 'servicios_monto_cobro_con_cobro') then
    alter table public.servicios add constraint servicios_monto_cobro_con_cobro
      check (monto_cobro_desplazamiento is null or cobro_desplazamiento);
  end if;
end $$;

-- 3. Candado de la columna nueva ----------------------------------------------------
-- SECURITY INVOKER (como proteger_campos_servicio): current_user es quien ejecuta el INSERT o UPDATE.
-- search_path fijo con pg_temp al final, como el resto de funciones de la HU09 y de esta HU.
create or replace function public.proteger_monto_cobro()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if es_usuario_app() then
    if (tg_op = 'INSERT' and new.monto_cobro_desplazamiento is not null)
    or (tg_op = 'UPDATE' and new.monto_cobro_desplazamiento is distinct from old.monto_cobro_desplazamiento) then
      raise exception 'Cambio no permitido (el cobro lo fija el sistema)';
    end if;
  end if;
  return new;
end $function$;

drop trigger if exists servicios_proteger_monto on public.servicios;
create trigger servicios_proteger_monto
  before insert or update on public.servicios
  for each row execute function public.proteger_monto_cobro();

notify pgrst, 'reload schema';

commit;
