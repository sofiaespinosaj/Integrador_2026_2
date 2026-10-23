-- ============================================================
-- HU18 · MIGRACIÓN A de 3 · excepciones de la inspección final y candado de inmutabilidad   (NO EJECUTADA — la ejecuta Sofía)
--
-- Qué hace (todo nuevo; no modifica ninguna tabla, función, política ni trigger existente):
--   1. Tabla public.inspeccion_excepciones: un ángulo EXIGIDO de la inspección final que el conductor no pudo fotografiar, con un
--      motivo de LISTA CERRADA (sin texto libre), el actor y la hora. Estado activa|retirada: NUNCA se borra (D16). Índice único
--      parcial por (inspeccion_id, angulo) solo para las activas. `creada_por` y `retirada_por` SIN FK a auth.users (regla HU33).
--      FK a inspecciones(id) ON DELETE CASCADE: el borrado de un servicio (HU33) sigue funcionando.
--   2. Triggers de inmutabilidad de la tabla (equivalentes a los de HU13 para fotos): solo entra activa y en una inspección FINAL en
--      curso; solo cambia activa -> retirada, con la inspección en curso; sin DELETE directo ni TRUNCATE. La hora la pone la base.
--   3. RLS y permisos: el backend (service_role) SELECT, INSERT y UPDATE; el conductor asignado y el administrador solo LEEN
--      (políticas); el cliente no tiene política (no ve nada). Ni anon ni authenticated escriben.
--   4. Trigger hu18_inspeccion_final_antes_update sobre `inspecciones` (D21): una inspección tipo 'final' ya CERRADA no admite
--      ningún cambio de su fila. ÚNICA excepción, explícita y acotada: una actualización que solo ponga en NULL
--      `correcciones_cliente` y/u `observaciones_conductor` (es lo que hace anonimizar_cuenta, HU33 y HU15-D) o que no cambie
--      ningún valor. NO modifica hu13_inspeccion_antes_update ni ningún objeto de HU13/HU33. No actúa sobre la inspección INICIAL.
-- Qué NO toca: inspecciones/inspeccion_fotos (esquema), funciones y triggers de HU13, HU15 y HU33, cambiar_estado_servicio.
-- Guardia: se detiene si faltan las tablas o funciones de HU13, es_conductor_de/es_admin, las columnas correcciones_cliente y
--   observaciones_conductor, el valor 'final' del tipo de inspección, o si `inspecciones` tiene una columna updated_at (el trigger
--   de D21 compara la fila completa y habría que revisarlo). Se puede repetir (if not exists / create or replace / drop trigger if exists).
-- Verificación: sql/A-verificar.sql · Reversa: sql/A-reversa.sql · Requisitos: RH18-40 a 43, RH18-63, RH18-64, RH18-67, RH18-82, RH18-86.
-- ============================================================
begin;

-- 0. Guardia ---------------------------------------------------------------------
do $$
declare
  v_tipo_enum boolean;
  v_tiene_final boolean;
begin
  if to_regclass('public.inspecciones') is null or to_regclass('public.inspeccion_fotos') is null then
    raise exception 'Faltan las tablas inspecciones o inspeccion_fotos (HU13): no se continúa';
  end if;
  if to_regprocedure('public.hu13_cerrar_inspeccion(uuid, uuid, text[], integer)') is null then
    raise exception 'Falta hu13_cerrar_inspeccion (HU13): no se continúa';
  end if;
  if not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'es_conductor_de')
     or not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'es_admin') then
    raise exception 'Faltan es_conductor_de o es_admin: no se continúa';
  end if;
  if (select count(*) from information_schema.columns c
       where c.table_schema = 'public' and c.table_name = 'inspecciones'
         and c.column_name in ('correcciones_cliente', 'observaciones_conductor')) <> 2 then
    raise exception 'inspecciones no tiene correcciones_cliente y observaciones_conductor: no se continúa';
  end if;
  if exists (select 1 from information_schema.columns c
              where c.table_schema = 'public' and c.table_name = 'inspecciones' and c.column_name = 'updated_at') then
    raise exception 'inspecciones tiene una columna updated_at: revisar el trigger de D21 antes de continuar';
  end if;
  select (t.typtype = 'e') into v_tipo_enum
    from pg_attribute a join pg_type t on t.oid = a.atttypid
   where a.attrelid = 'public.inspecciones'::regclass and a.attname = 'tipo' and not a.attisdropped;
  if v_tipo_enum is null then
    raise exception 'inspecciones no tiene la columna tipo: no se continúa';
  end if;
  if v_tipo_enum then
    select exists (select 1 from pg_enum e join pg_attribute a on a.atttypid = e.enumtypid
                    where a.attrelid = 'public.inspecciones'::regclass and a.attname = 'tipo' and e.enumlabel = 'final')
      into v_tiene_final;
    if not v_tiene_final then
      raise exception 'El tipo de inspección no tiene el valor final: no se continúa';
    end if;
  end if;
end $$;

-- 1. Tabla ------------------------------------------------------------------------
create table if not exists public.inspeccion_excepciones (
  id            uuid primary key default gen_random_uuid(),
  inspeccion_id uuid not null references public.inspecciones(id) on delete cascade,
  angulo        varchar(50) not null,
  motivo        text not null,
  estado        text not null default 'activa',
  creada_por    uuid not null,
  created_at    timestamptz not null default now(),
  retirada_por  uuid,
  retirada_at   timestamptz,
  constraint inspeccion_excepciones_angulo_check check (angulo ~ '^[a-z_]{1,50}$'),
  constraint inspeccion_excepciones_motivo_check
    check (motivo in ('espacio_insuficiente', 'acceso_bloqueado', 'condiciones_inseguras', 'iluminacion_insuficiente', 'falla_del_dispositivo')),
  constraint inspeccion_excepciones_estado_check check (estado in ('activa', 'retirada')),
  constraint inspeccion_excepciones_retiro_check check ((estado = 'activa') = (retirada_por is null and retirada_at is null))
);

-- Una sola excepción ACTIVA por ángulo e inspección (las retiradas se conservan y no cuentan).
create unique index if not exists inspeccion_excepciones_activa_uq
  on public.inspeccion_excepciones (inspeccion_id, angulo) where estado = 'activa';
create index if not exists inspeccion_excepciones_inspeccion_idx
  on public.inspeccion_excepciones (inspeccion_id);

comment on table public.inspeccion_excepciones is
  'HU18: ángulo exigido de la inspección FINAL que no se pudo fotografiar. Motivo de lista cerrada, sin texto libre. Nunca se borra: activa|retirada.';
comment on column public.inspeccion_excepciones.creada_por is 'HU18: user id (auth) del conductor que registró la excepción. Sin FK a auth.users (regla HU33).';
comment on column public.inspeccion_excepciones.retirada_por is 'HU18: user id (auth) de quien la retiró (o cerró la inspección con una toma confirmada en ese ángulo). Sin FK.';
comment on column public.inspeccion_excepciones.created_at is 'HU18: hora del SERVIDOR (la fija el trigger hu18_excepcion_antes_insert).';
comment on column public.inspeccion_excepciones.retirada_at is 'HU18: hora del SERVIDOR (la fija el trigger hu18_excepcion_antes_update).';

-- 2. Candados de la tabla ----------------------------------------------------------
-- SQLSTATE propios (clase «H18», como H13xx y H15xx): H1802 inspección cerrada · H1810 operación no permitida sobre la excepción.
create or replace function public.hu18_excepcion_antes_insert()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_tipo   text;
  v_estado text;
begin
  select i.tipo::text, i.estado into v_tipo, v_estado from public.inspecciones i where i.id = new.inspeccion_id;
  if v_tipo is distinct from 'final' then
    raise exception 'Solo la inspección final admite excepciones' using errcode = 'H1810';
  end if;
  if v_estado is distinct from 'en_curso' then
    raise exception 'La inspección final está cerrada: no admite excepciones' using errcode = 'H1802';
  end if;
  if new.estado is distinct from 'activa' or new.retirada_por is not null or new.retirada_at is not null then
    raise exception 'Una excepción nueva siempre entra activa' using errcode = 'H1810';
  end if;
  new.created_at := clock_timestamp();        -- hora del servidor
  return new;
end $function$;

create or replace function public.hu18_excepcion_antes_update()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado text;
begin
  if new.id is distinct from old.id
     or new.inspeccion_id is distinct from old.inspeccion_id
     or new.angulo is distinct from old.angulo
     or new.motivo is distinct from old.motivo
     or new.creada_por is distinct from old.creada_por
     or new.created_at is distinct from old.created_at then
    raise exception 'Los datos de una excepción no se pueden modificar' using errcode = 'H1810';
  end if;

  if new.estado = old.estado then
    if new.retirada_por is distinct from old.retirada_por or new.retirada_at is distinct from old.retirada_at then
      raise exception 'El retiro de una excepción no se puede modificar' using errcode = 'H1810';
    end if;
    return new;
  end if;

  if not (old.estado = 'activa' and new.estado = 'retirada') then
    raise exception 'Cambio de estado de excepción no permitido (% a %)', old.estado, new.estado using errcode = 'H1810';
  end if;
  select i.estado into v_estado from public.inspecciones i where i.id = old.inspeccion_id;
  if v_estado is distinct from 'en_curso' then
    raise exception 'La inspección final está cerrada: sus excepciones no cambian' using errcode = 'H1802';
  end if;
  if new.retirada_por is null then
    raise exception 'Retirar una excepción exige indicar quién la retira' using errcode = 'H1810';
  end if;
  new.retirada_at := clock_timestamp();       -- hora del servidor
  return new;
end $function$;

create or replace function public.hu18_excepcion_antes_delete()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  -- En la cascada desde inspecciones (o desde servicios) la inspección ya no existe. Un DELETE directo, sí.
  if exists (select 1 from public.inspecciones i where i.id = old.inspeccion_id) then
    raise exception 'Las excepciones no se borran' using errcode = 'H1810';
  end if;
  return old;
end $function$;

create or replace function public.hu18_bloquear_truncate()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  raise exception 'No se puede vaciar %: es evidencia', tg_table_name using errcode = 'H1810';
end $function$;

drop trigger if exists hu18_excepcion_ins on public.inspeccion_excepciones;
create trigger hu18_excepcion_ins before insert on public.inspeccion_excepciones
  for each row execute function public.hu18_excepcion_antes_insert();
drop trigger if exists hu18_excepcion_upd on public.inspeccion_excepciones;
create trigger hu18_excepcion_upd before update on public.inspeccion_excepciones
  for each row execute function public.hu18_excepcion_antes_update();
drop trigger if exists hu18_excepcion_del on public.inspeccion_excepciones;
create trigger hu18_excepcion_del before delete on public.inspeccion_excepciones
  for each row execute function public.hu18_excepcion_antes_delete();
drop trigger if exists hu18_excepcion_trunc on public.inspeccion_excepciones;
create trigger hu18_excepcion_trunc before truncate on public.inspeccion_excepciones
  for each statement execute function public.hu18_bloquear_truncate();

-- 3. Permisos y RLS ------------------------------------------------------------------
alter table public.inspeccion_excepciones enable row level security;
-- Supabase concede ALL por defecto en las tablas nuevas: se quita TODO y se vuelve a dar solo lo necesario.
revoke all on table public.inspeccion_excepciones from public, anon, authenticated, service_role;
grant select, insert, update on table public.inspeccion_excepciones to service_role;   -- sin DELETE ni TRUNCATE
grant select on table public.inspeccion_excepciones to authenticated;                  -- RLS filtra

drop policy if exists conductor_asignado_ve_excepciones on public.inspeccion_excepciones;
create policy conductor_asignado_ve_excepciones on public.inspeccion_excepciones
  for select to authenticated
  using (exists (select 1 from public.inspecciones i
                  where i.id = inspeccion_excepciones.inspeccion_id
                    and public.es_conductor_de(i.servicio_id)));

drop policy if exists admin_ve_excepciones on public.inspeccion_excepciones;
create policy admin_ve_excepciones on public.inspeccion_excepciones
  for select to authenticated
  using (public.es_admin());

-- 4. Trigger de inmutabilidad total de la inspección FINAL cerrada (D21) ----------------------------------------------
-- Rutas legítimas que actualizan inspecciones (verificadas en design.md §2.6): anonimizar_cuenta (HU15-D líneas 91 y 118; HU33-A
-- líneas 408 y 429) pone en NULL correcciones_cliente y observaciones_conductor SIN filtrar por tipo, estado ni valor.
create or replace function public.hu18_inspeccion_final_antes_update()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if old.tipo::text = 'final' and old.estado = 'cerrada' then
    -- Pasa: nada cambia salvo correcciones_cliente y/u observaciones_conductor, y solo hacia NULL (o sin cambio de valor).
    -- Una actualización sin cambios reales también pasa (anonimizar_cuenta actualiza todas las filas sin filtrar por valor).
    if (to_jsonb(new) - 'correcciones_cliente' - 'observaciones_conductor')
         = (to_jsonb(old) - 'correcciones_cliente' - 'observaciones_conductor')
       and (new.correcciones_cliente is null or new.correcciones_cliente is not distinct from old.correcciones_cliente)
       and (new.observaciones_conductor is null or new.observaciones_conductor is not distinct from old.observaciones_conductor) then
      return new;
    end if;
    raise exception 'La inspección final está cerrada y no se puede modificar' using errcode = 'H1809';
  end if;
  return new;
end $function$;

drop trigger if exists hu18_inspeccion_final_upd on public.inspecciones;
create trigger hu18_inspeccion_final_upd before update on public.inspecciones
  for each row execute function public.hu18_inspeccion_final_antes_update();

-- Las funciones de trigger no se llaman a mano: se les quita el EXECUTE por defecto (los triggers siguen funcionando).
revoke execute on function public.hu18_excepcion_antes_insert() from public, anon, authenticated;
revoke execute on function public.hu18_excepcion_antes_update() from public, anon, authenticated;
revoke execute on function public.hu18_excepcion_antes_delete() from public, anon, authenticated;
revoke execute on function public.hu18_bloquear_truncate() from public, anon, authenticated;
revoke execute on function public.hu18_inspeccion_final_antes_update() from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
