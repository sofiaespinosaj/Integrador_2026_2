-- ============================================================
-- HU18 · MIGRACIÓN B de 3 · funciones de la inspección final y lectura para HU19   (NO EJECUTADA — la ejecuta Sofía)
-- Requiere la migración A. Nada del backend las llama todavía: es seguro ejecutarla sola.
--
-- Cuatro funciones SECURITY DEFINER (search_path = public, pg_temp), ejecutables SOLO por service_role (el backend):
--   · hu18_registrar_excepcion(...)       registra una excepción para un ángulo EXIGIDO (motivo de lista cerrada), con el tope.
--   · hu18_retirar_excepcion(...)         pasa una excepción de activa a retirada (nunca se borra).
--   · hu18_cerrar_inspeccion_final(...)   cierre ATÓMICO de la final: bloquea la inspección, calcula los ángulos exigidos, aplica el
--                                         tope, retira las excepciones sustituidas por una toma y LLAMA a hu13_cerrar_inspeccion
--                                         (que no se modifica) con la lista de ángulos que deben tener foto.
--   · hu18_comparativo_final(...)         lectura para HU19: una fila por ángulo (comparable | no_comparable | sin_base_inicial);
--                                         cero filas si la final no está cerrada o no existe.
--
-- «Ángulo exigido» (RH18-32, RH18-34, D5, D17): las obligatorias de la plantilla + las opcionales que tengan una toma `confirmada`
--   en la inspección INICIAL CERRADA del mismo servicio. Sin inicial cerrada solo se exigen las obligatorias. El backend pasa las
--   dos listas (viven en la plantilla v1, que no se copia a SQL); la base calcula la parte que depende de otra inspección.
-- Tope (D15): se cuentan solo las excepciones activas «EFECTIVAS» (las de ángulos SIN toma confirmada), con el mismo criterio al
--   registrar y al cerrar. p_max_activas lo manda el backend (hoy 3, provisional) y debe ser MENOR que el número de obligatorias:
--   hu13_cerrar_inspeccion cierra con una lista vacía (HU13-B línea 303-309), así la final nunca cierra sin fotos.
-- SQLSTATE propios (clase «H18»): H1802 inspección cerrada · H1803 ángulo no exigido · H1804 el ángulo ya tiene una toma confirmada
--   · H1805 tope de excepciones · H1806 excepción inexistente · H1807 motivo no válido · H1808 ya hay otra excepción activa en el ángulo
--   · (H1809 y H1810 los lanzan los triggers de la migración A). P0002 = inspección inexistente o que no es final (como HU13).
-- Qué NO toca: hu13_*, hu15_*, anonimizar_cuenta, cambiar_estado_servicio, ninguna tabla existente.
-- Guardia: se detiene si falta la migración A. Se puede repetir (create or replace; solo nombres hu18_*).
-- Verificación: sql/B-verificar.sql y sql/prueba-ejecutable.sql · Reversa: sql/B-reversa.sql
-- ============================================================
begin;

do $$
begin
  if to_regclass('public.inspeccion_excepciones') is null then
    raise exception 'Ejecuta primero la migración A (falta la tabla inspeccion_excepciones)';
  end if;
  if to_regprocedure('public.hu13_cerrar_inspeccion(uuid, uuid, text[], integer)') is null then
    raise exception 'Falta hu13_cerrar_inspeccion (HU13)';
  end if;
end $$;

-- 1. Registrar una excepción -------------------------------------------------------------
create or replace function public.hu18_registrar_excepcion(
  p_inspeccion_id uuid,
  p_angulo        text,
  p_motivo        text,
  p_actor         uuid,
  p_obligatorios  text[],
  p_opcionales    text[],
  p_max_activas   integer
) returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado   text;
  v_tipo     text;
  v_servicio uuid;
  v_exc      public.inspeccion_excepciones;
  v_activas  integer;
begin
  -- Un NULL en las listas no puede saltarse la comprobación de «ángulo exigido»: `p_angulo = any(NULL)` da NULL y el `if not (...)`
  -- no se dispararía. Se normalizan a listas vacías (sin obligatorias el tope es inválido; sin opcionales ningún opcional se exige).
  p_obligatorios := coalesce(p_obligatorios, '{}'::text[]);
  p_opcionales   := coalesce(p_opcionales, '{}'::text[]);
  -- El tope debe ser menor que el número de obligatorias: así una final nunca cierra sin fotos.
  if p_max_activas is null or p_max_activas < 1 or p_max_activas >= coalesce(cardinality(p_obligatorios), 0) then
    raise exception 'p_max_activas no es válido';
  end if;
  if p_actor is null then
    raise exception 'p_actor es obligatorio';
  end if;

  select i.estado, i.tipo::text, i.servicio_id into v_estado, v_tipo, v_servicio
    from public.inspecciones i where i.id = p_inspeccion_id for update;      -- serializa registros y cierres
  if v_estado is null or v_tipo <> 'final' then
    raise exception 'inspeccion_no_existe' using errcode = 'P0002';
  end if;
  if v_estado <> 'en_curso' then
    raise exception 'inspeccion_cerrada' using errcode = 'H1802';
  end if;
  if p_motivo is null or p_motivo not in ('espacio_insuficiente', 'acceso_bloqueado', 'condiciones_inseguras',
                                          'iluminacion_insuficiente', 'falla_del_dispositivo') then
    raise exception 'motivo_no_valido' using errcode = 'H1807';
  end if;

  -- Solo un ángulo EXIGIDO admite excepción.
  if p_angulo is null or not (p_angulo = any (p_obligatorios)
          or (p_angulo = any (p_opcionales) and exists (
                select 1
                  from public.inspecciones ini
                  join public.inspeccion_fotos f on f.inspeccion_id = ini.id
                 where ini.servicio_id = v_servicio and ini.tipo::text = 'inicial' and ini.estado = 'cerrada'
                   and f.angulo = p_angulo and f.estado = 'confirmada'))) then
    raise exception 'angulo_no_exigido' using errcode = 'H1803';
  end if;
  -- Un ángulo con una toma ya confirmada no necesita excepción.
  if exists (select 1 from public.inspeccion_fotos f
              where f.inspeccion_id = p_inspeccion_id and f.angulo = p_angulo and f.estado = 'confirmada') then
    raise exception 'angulo_con_toma_confirmada' using errcode = 'H1804';
  end if;

  -- Idempotente por (ángulo, motivo); otra excepción activa distinta en el mismo ángulo se rechaza.
  select * into v_exc from public.inspeccion_excepciones e
   where e.inspeccion_id = p_inspeccion_id and e.angulo = p_angulo and e.estado = 'activa';
  if found then
    if v_exc.motivo = p_motivo then
      return jsonb_build_object('repetida', true, 'excepcion', to_jsonb(v_exc));
    end if;
    raise exception 'excepcion_ya_registrada' using errcode = 'H1808';
  end if;

  -- Efectivas (criterio único, D15): solo las activas de ángulos SIN toma confirmada; las demás ya fueron sustituidas por una foto.
  select count(*) into v_activas from public.inspeccion_excepciones e
   where e.inspeccion_id = p_inspeccion_id and e.estado = 'activa'
     and not exists (select 1 from public.inspeccion_fotos f
                      where f.inspeccion_id = p_inspeccion_id and f.angulo = e.angulo and f.estado = 'confirmada');
  if v_activas >= p_max_activas then
    raise exception 'tope_excepciones' using errcode = 'H1805', hint = p_max_activas::text;
  end if;

  insert into public.inspeccion_excepciones (inspeccion_id, angulo, motivo, creada_por)
  values (p_inspeccion_id, p_angulo, p_motivo, p_actor)
  returning * into v_exc;
  return jsonb_build_object('repetida', false, 'excepcion', to_jsonb(v_exc));
end $function$;

-- 2. Retirar una excepción ---------------------------------------------------------------
create or replace function public.hu18_retirar_excepcion(
  p_inspeccion_id uuid,
  p_excepcion_id  uuid,
  p_actor         uuid
) returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado text;
  v_tipo   text;
  v_exc    public.inspeccion_excepciones;
begin
  if p_actor is null then
    raise exception 'p_actor es obligatorio';
  end if;
  select i.estado, i.tipo::text into v_estado, v_tipo
    from public.inspecciones i where i.id = p_inspeccion_id for update;
  if v_estado is null or v_tipo <> 'final' then
    raise exception 'inspeccion_no_existe' using errcode = 'P0002';
  end if;
  select * into v_exc from public.inspeccion_excepciones e
   where e.id = p_excepcion_id and e.inspeccion_id = p_inspeccion_id;
  if not found then
    raise exception 'excepcion_no_existe' using errcode = 'H1806';
  end if;
  if v_exc.estado = 'retirada' then
    return jsonb_build_object('repetida', true);                            -- idempotente
  end if;
  if v_estado <> 'en_curso' then
    raise exception 'inspeccion_cerrada' using errcode = 'H1802';
  end if;
  update public.inspeccion_excepciones e set estado = 'retirada', retirada_por = p_actor where e.id = p_excepcion_id;
  return jsonb_build_object('repetida', false);
end $function$;

-- 3. Cierre atómico de la inspección final --------------------------------------------------
create or replace function public.hu18_cerrar_inspeccion_final(
  p_inspeccion_id uuid,
  p_actor         uuid,
  p_obligatorios  text[],
  p_opcionales    text[],
  p_version       integer,
  p_max_activas   integer
) returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado             text;
  v_tipo               text;
  v_servicio           uuid;
  v_exigidos           text[];
  v_con_foto           text[];
  v_activas_efectivas  integer;
  v_faltan             text[];
  v_res                jsonb;
  v_n                  integer;
begin
  -- Mismas listas normalizadas que en el registro (un NULL equivale a una lista vacía).
  p_obligatorios := coalesce(p_obligatorios, '{}'::text[]);
  p_opcionales   := coalesce(p_opcionales, '{}'::text[]);
  -- Mismo criterio que el registro: el tope siempre menor que las obligatorias (hu13_cerrar_inspeccion cierra con una lista vacía).
  if p_max_activas is null or p_max_activas < 1 or p_max_activas >= coalesce(cardinality(p_obligatorios), 0) then
    raise exception 'p_max_activas no es válido';
  end if;
  if p_actor is null then
    raise exception 'p_actor es obligatorio';
  end if;

  select i.estado, i.tipo::text, i.servicio_id into v_estado, v_tipo, v_servicio
    from public.inspecciones i where i.id = p_inspeccion_id for update;
  if v_estado is null or v_tipo <> 'final' then
    raise exception 'inspeccion_no_existe' using errcode = 'P0002';
  end if;
  if v_estado = 'cerrada' then
    return jsonb_build_object('cerrada', true, 'repetida', true);           -- idempotente
  end if;

  -- Ángulos exigidos: obligatorias + opcionales con toma confirmada en la inspección INICIAL CERRADA del servicio.
  v_exigidos := p_obligatorios || coalesce((
      select array_agg(u.o order by u.ord)
        from unnest(p_opcionales) with ordinality as u(o, ord)
       where exists (select 1
                       from public.inspecciones ini
                       join public.inspeccion_fotos f on f.inspeccion_id = ini.id
                      where ini.servicio_id = v_servicio and ini.tipo::text = 'inicial' and ini.estado = 'cerrada'
                        and f.angulo = u.o and f.estado = 'confirmada')), '{}'::text[]);

  -- Tope sobre las excepciones activas EFECTIVAS (las de ángulos que no terminaron con toma confirmada).
  select count(*) into v_activas_efectivas from public.inspeccion_excepciones e
   where e.inspeccion_id = p_inspeccion_id and e.estado = 'activa'
     and not exists (select 1 from public.inspeccion_fotos f
                      where f.inspeccion_id = p_inspeccion_id and f.angulo = e.angulo and f.estado = 'confirmada');
  if v_activas_efectivas > p_max_activas then
    raise exception 'tope_excepciones' using errcode = 'H1805', hint = p_max_activas::text;
  end if;

  -- Faltantes: exigidos sin toma confirmada ni excepción activa. Las comprobaciones previas no escriben nada.
  select coalesce(array_agg(u.x order by u.ord), '{}'::text[]) into v_faltan
    from unnest(v_exigidos) with ordinality as u(x, ord)
   where not exists (select 1 from public.inspeccion_fotos f
                      where f.inspeccion_id = p_inspeccion_id and f.angulo = u.x and f.estado = 'confirmada')
     and not exists (select 1 from public.inspeccion_excepciones e
                      where e.inspeccion_id = p_inspeccion_id and e.angulo = u.x and e.estado = 'activa');
  if cardinality(v_faltan) > 0 then
    return jsonb_build_object('cerrada', false, 'faltan', to_jsonb(v_faltan));
  end if;

  -- Sustitución (D16): una excepción activa en un ángulo con toma confirmada pasa a «retirada» (actor = quien cierra).
  -- Va ANTES de cerrar: el candado de excepciones exige la inspección en curso.
  update public.inspeccion_excepciones e set estado = 'retirada', retirada_por = p_actor
   where e.inspeccion_id = p_inspeccion_id and e.estado = 'activa'
     and exists (select 1 from public.inspeccion_fotos f
                  where f.inspeccion_id = p_inspeccion_id and f.angulo = e.angulo and f.estado = 'confirmada');

  -- Ángulos que deben tener foto: los exigidos sin excepción activa.
  select coalesce(array_agg(u.x order by u.ord), '{}'::text[]) into v_con_foto
    from unnest(v_exigidos) with ordinality as u(x, ord)
   where not exists (select 1 from public.inspeccion_excepciones e
                      where e.inspeccion_id = p_inspeccion_id and e.angulo = u.x and e.estado = 'activa');

  -- Cierre de HU13 (sin modificarla): vuelve a comprobar las tomas confirmadas, descarta las `subida` y cierra, en esta transacción.
  v_res := public.hu13_cerrar_inspeccion(p_inspeccion_id, p_actor, v_con_foto, p_version);
  if coalesce((v_res ->> 'cerrada')::boolean, false) is not true then
    return v_res;
  end if;

  select count(*) into v_n from public.inspeccion_excepciones e where e.inspeccion_id = p_inspeccion_id and e.estado = 'activa';
  return jsonb_build_object('cerrada', true, 'repetida', false, 'excepciones', v_n);
end $function$;

-- 4. Lectura para HU19 ------------------------------------------------------------------------------
-- Una FUNCIÓN y no una vista: una vista corre con los permisos del dueño y no recibe parámetros. Recibe los ángulos de la plantilla.
-- Precedencia por ángulo: sin_base_inicial > no_comparable (excepción) > comparable. Sin final cerrada o inexistente (por ejemplo,
-- tras el bypass del admin) devuelve CERO filas, sin error (D20).
create or replace function public.hu18_comparativo_final(p_servicio_id uuid, p_angulos text[])
 returns table (servicio_id uuid, angulo text, foto_inicial_id uuid, foto_final_id uuid, excepcion_motivo text, resultado text)
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
  with fin as (
    select i.id from public.inspecciones i
     where i.servicio_id = p_servicio_id and i.tipo::text = 'final' and i.estado = 'cerrada'),
  ini as (
    select i.id from public.inspecciones i
     where i.servicio_id = p_servicio_id and i.tipo::text = 'inicial' and i.estado = 'cerrada')
  select p_servicio_id,
         a.angulo,
         fi.id,
         ff.id,
         ex.motivo,
         case when fi.id is null then 'sin_base_inicial'
              when ex.id is not null then 'no_comparable'
              when ff.id is not null then 'comparable'
              else 'no_comparable' end
    from fin
   cross join unnest(p_angulos) as a(angulo)
    left join lateral (select f.id from public.inspeccion_fotos f join ini on f.inspeccion_id = ini.id
                        where f.angulo = a.angulo and f.estado = 'confirmada' limit 1) fi on true
    left join lateral (select f.id from public.inspeccion_fotos f
                        where f.inspeccion_id = fin.id and f.angulo = a.angulo and f.estado = 'confirmada' limit 1) ff on true
    left join lateral (select e.id, e.motivo from public.inspeccion_excepciones e
                        where e.inspeccion_id = fin.id and e.angulo = a.angulo and e.estado = 'activa' limit 1) ex on true
   order by array_position(p_angulos, a.angulo);
$function$;

-- 5. Permisos: solo el backend. Supabase concede EXECUTE por defecto a anon y authenticated en las funciones nuevas.
revoke all on function public.hu18_registrar_excepcion(uuid, text, text, uuid, text[], text[], integer) from public, anon, authenticated;
revoke all on function public.hu18_retirar_excepcion(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.hu18_cerrar_inspeccion_final(uuid, uuid, text[], text[], integer, integer) from public, anon, authenticated;
revoke all on function public.hu18_comparativo_final(uuid, text[]) from public, anon, authenticated;
grant execute on function public.hu18_registrar_excepcion(uuid, text, text, uuid, text[], text[], integer) to service_role;
grant execute on function public.hu18_retirar_excepcion(uuid, uuid, uuid) to service_role;
grant execute on function public.hu18_cerrar_inspeccion_final(uuid, uuid, text[], text[], integer, integer) to service_role;
grant execute on function public.hu18_comparativo_final(uuid, text[]) to service_role;

notify pgrst, 'reload schema';

commit;
