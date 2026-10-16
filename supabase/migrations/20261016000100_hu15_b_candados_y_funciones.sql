-- ============================================================
-- HU15 · MIGRACIÓN B de D · candados y funciones del reporte   (NO EJECUTADA — la ejecuta Sofía)
-- Requiere la migración A. Nada del backend las llama todavía: es seguro ejecutarla sola.
--
-- 1. Candados (triggers), que valen INCLUSO con la llave de servicio:
--    · reporte (comentario_cliente: se escribe una vez, al responder; después solo NULL): solo estas transiciones → generando→borrador_ia|borrador_manual · borrador_*→enviado_cliente ·
--      enviado_cliente→aceptado|con_discrepancia · con_discrepancia→reemplazado. `aceptado` y `reemplazado` son TERMINALES.
--      En un reporte terminal solo se permite marcar el aviso como visto (una vez) y dejar en NULL el comentario del cliente
--      (anonimización, HU33). Las columnas de identidad nunca cambian. Sin DELETE directo ni TRUNCATE; la cascada sí.
--    · hallazgos: solo se insertan/actualizan según el estado del reporte (IA solo mientras `generando`; el conductor y la
--      auditoría en borrador; el cliente en `enviado_cliente`); la foto debe ser una toma CONFIRMADA de la misma inspección.
-- 2. Funciones del backend (SECURITY DEFINER, search_path = public, pg_temp, EXECUTE solo service_role): crear, reclamar,
--    agregar hallazgos de IA, terminar el análisis, enviar, responder (aceptar/rechazar con correcciones) y ajustar (versión nueva).
--    enviar y ajustar comprueban que p_usuario es el CONDUCTOR asignado al servicio; responder, que es el CLIENTE dueño; si no,
--    H1508 (igual que «reporte inexistente»). El administrador NO usa estas funciones: su salida es la transición de HU09 con motivo.
--
-- SQLSTATE propios (clase «H15», como H13xx de HU13): H1501 campos fijos · H1502 reporte definitivo · H1503 estado no permitido ·
--   H1504 hallazgo fuera de estado · H1505 discrepancia sin detalle · H1506 hallazgos sin revisar · H1507 inspección no cerrada ·
--   H1508 reporte inexistente · H1509 la foto no corresponde.
-- Marcas de la transacción: `hu15.copia` (solo la función de ajuste la pone, para copiar hallazgos a la versión nueva).
-- Guardia: se detiene si falta la migración A. Se puede repetir (create or replace / drop trigger if exists, solo nombres hu15_*).
-- Verificación: B-verificar.sql y prueba-ejecutable.sql · Reversa: B-reversa.sql
-- ============================================================
begin;

do $$
begin
  if to_regclass('public.reportes_estado_inicial') is null or to_regclass('public.reporte_hallazgos') is null then
    raise exception 'Ejecuta primero la migración A (faltan las tablas del reporte)';
  end if;
  if to_regprocedure('public.hu13_cerrar_inspeccion(uuid, uuid, text[], integer)') is null then
    raise exception 'Falta HU13 (hu13_cerrar_inspeccion)';
  end if;
end $$;

-- 1. Triggers de reportes_estado_inicial ------------------------------------------------
create or replace function public.hu15_reporte_antes_insert()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.version = 1 then
    if new.estado not in ('generando', 'borrador_manual') then
      raise exception 'Un reporte nuevo nace generándose o en borrador manual' using errcode = 'H1503';
    end if;
  else
    -- Una versión nueva solo nace al ajustar una discrepancia: la anterior ya está «reemplazado» y la nueva es un borrador.
    if new.estado <> 'borrador_manual' or new.motivo_manual is distinct from 'ajuste_discrepancia'
       or not exists (select 1 from public.reportes_estado_inicial r
                       where r.inspeccion_id = new.inspeccion_id and r.version = new.version - 1 and r.estado = 'reemplazado') then
      raise exception 'Una versión nueva solo nace al ajustar una discrepancia' using errcode = 'H1503';
    end if;
  end if;
  return new;
end $function$;

create or replace function public.hu15_reporte_antes_update()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.id is distinct from old.id or new.inspeccion_id is distinct from old.inspeccion_id
     or new.servicio_id is distinct from old.servicio_id or new.version is distinct from old.version
     or new.created_at is distinct from old.created_at then
    raise exception 'Los datos de identidad del reporte no cambian' using errcode = 'H1501';
  end if;
  -- El comentario del cliente se escribe UNA sola vez, justo al responder (enviado_cliente -> aceptado | con_discrepancia) y solo si
  -- estaba vacío. Fuera de eso solo puede borrarse (poner NULL: anonimización de la cuenta, HU33).
  if new.comentario_cliente is distinct from old.comentario_cliente and new.comentario_cliente is not null then
    if not (old.comentario_cliente is null and old.estado = 'enviado_cliente'
            and new.estado in ('aceptado', 'con_discrepancia')) then
      raise exception 'El comentario del cliente no se edita' using errcode = 'H1501';
    end if;
  end if;

  if old.estado in ('aceptado', 'reemplazado') then
    -- Terminal: solo el aviso de «visto» (una vez) y el borrado del comentario.
    if (to_jsonb(new) - 'visto_conductor_at' - 'comentario_cliente' - 'updated_at')
       is distinct from (to_jsonb(old) - 'visto_conductor_at' - 'comentario_cliente' - 'updated_at') then
      raise exception 'El reporte ya es definitivo' using errcode = 'H1502';
    end if;
    if new.visto_conductor_at is distinct from old.visto_conductor_at and old.visto_conductor_at is not null then
      raise exception 'El reporte ya es definitivo' using errcode = 'H1502';
    end if;
    new.updated_at := now();
    return new;
  end if;

  if new.estado is distinct from old.estado then
    if not ((old.estado, new.estado) in (
         ('generando', 'borrador_ia'), ('generando', 'borrador_manual'),
         ('borrador_ia', 'enviado_cliente'), ('borrador_manual', 'enviado_cliente'),
         ('enviado_cliente', 'aceptado'), ('enviado_cliente', 'con_discrepancia'),
         ('con_discrepancia', 'reemplazado'))) then
      raise exception 'Transición de reporte no permitida (% a %)', old.estado, new.estado using errcode = 'H1503';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $function$;

create or replace function public.hu15_reporte_antes_delete()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  -- En la cascada desde la inspección o el servicio, esas filas ya no existen. Un DELETE directo, sí.
  if exists (select 1 from public.inspecciones i where i.id = old.inspeccion_id)
     and exists (select 1 from public.servicios s where s.id = old.servicio_id) then
    raise exception 'Los reportes no se borran' using errcode = 'H1502';
  end if;
  return old;
end $function$;

-- 2. Triggers de reporte_hallazgos -------------------------------------------------------
create or replace function public.hu15_hallazgo_antes_insert()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado text;
  v_ok     boolean;
begin
  select r.estado into v_estado from public.reportes_estado_inicial r where r.id = new.reporte_id;
  if not found then
    raise exception 'Reporte inexistente' using errcode = 'H1508';
  end if;
  -- La foto debe ser una toma confirmada de la MISMA inspección del reporte.
  if not exists (select 1 from public.inspeccion_fotos f
                   join public.reportes_estado_inicial r on r.inspeccion_id = f.inspeccion_id
                  where f.id = new.foto_id and r.id = new.reporte_id and f.estado = 'confirmada') then
    raise exception 'La foto no corresponde al reporte' using errcode = 'H1509';
  end if;
  if coalesce(current_setting('hu15.copia', true), '') = '1' then
    return new;      -- copia a la versión nueva (función de ajuste)
  end if;
  if new.origen = 'ia' then
    v_ok := v_estado = 'generando' and new.estado = 'propuesto';
  elsif new.origen = 'cliente' then
    v_ok := v_estado = 'enviado_cliente' and new.estado = 'agregado_a_mano';
  else
    v_ok := v_estado in ('borrador_ia', 'borrador_manual') and new.estado = 'agregado_a_mano';
  end if;
  if not v_ok then
    raise exception 'No se puede agregar este hallazgo en el estado actual del reporte' using errcode = 'H1504';
  end if;
  return new;
end $function$;

create or replace function public.hu15_hallazgo_antes_update()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado text;
begin
  select r.estado into v_estado from public.reportes_estado_inicial r where r.id = old.reporte_id;
  if new.id is distinct from old.id or new.reporte_id is distinct from old.reporte_id or new.foto_id is distinct from old.foto_id
     or new.tipo is distinct from old.tipo or new.zona_x is distinct from old.zona_x or new.zona_y is distinct from old.zona_y
     or new.zona_ancho is distinct from old.zona_ancho or new.zona_alto is distinct from old.zona_alto
     or new.confianza is distinct from old.confianza or new.origen is distinct from old.origen
     or new.descripcion is distinct from old.descripcion or new.autor_id is distinct from old.autor_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Los datos del hallazgo no cambian' using errcode = 'H1504';
  end if;
  -- El texto libre solo se edita donde corresponde; por fuera de eso solo puede quedar en NULL (anonimización, HU33).
  if new.comentario is distinct from old.comentario and new.comentario is not null
     and v_estado not in ('borrador_ia', 'borrador_manual') then
    raise exception 'El comentario no se edita en este estado' using errcode = 'H1504';
  end if;
  if new.comentario_cliente is distinct from old.comentario_cliente and new.comentario_cliente is not null
     and v_estado <> 'enviado_cliente' then
    raise exception 'El comentario del cliente no se edita en este estado' using errcode = 'H1504';
  end if;

  if v_estado in ('borrador_ia', 'borrador_manual') then
    -- Auditoría del conductor: confirma o descarta (no vuelve a «propuesto»). Las marcas del cliente solo se pueden limpiar.
    if new.estado is distinct from old.estado and new.estado = 'propuesto' then
      raise exception 'Un hallazgo revisado no vuelve a propuesto' using errcode = 'H1504';
    end if;
    if new.no_coincide is distinct from old.no_coincide and new.no_coincide then
      raise exception 'Solo el cliente marca que no coincide' using errcode = 'H1504';
    end if;
  elsif v_estado = 'enviado_cliente' then
    -- El cliente marca «no coincide» y comenta; el estado del hallazgo no cambia.
    if new.estado is distinct from old.estado then
      raise exception 'El estado del hallazgo no cambia en un reporte enviado' using errcode = 'H1504';
    end if;
  else
    if new.estado is distinct from old.estado or new.no_coincide is distinct from old.no_coincide then
      raise exception 'El reporte ya no admite cambios' using errcode = 'H1502';
    end if;
  end if;
  return new;
end $function$;

create or replace function public.hu15_hallazgo_antes_delete()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  -- En la cascada (desde el reporte o desde la foto) una de las dos filas ya no existe. Un DELETE directo, sí.
  if exists (select 1 from public.reportes_estado_inicial r where r.id = old.reporte_id)
     and exists (select 1 from public.inspeccion_fotos f where f.id = old.foto_id) then
    raise exception 'Los hallazgos no se borran' using errcode = 'H1502';
  end if;
  return old;
end $function$;

create or replace function public.hu15_bloquear_truncate()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  raise exception 'No se puede vaciar %: es evidencia', tg_table_name using errcode = 'H1502';
end $function$;

drop trigger if exists hu15_reporte_ins on public.reportes_estado_inicial;
create trigger hu15_reporte_ins before insert on public.reportes_estado_inicial
  for each row execute function public.hu15_reporte_antes_insert();
drop trigger if exists hu15_reporte_upd on public.reportes_estado_inicial;
create trigger hu15_reporte_upd before update on public.reportes_estado_inicial
  for each row execute function public.hu15_reporte_antes_update();
drop trigger if exists hu15_reporte_del on public.reportes_estado_inicial;
create trigger hu15_reporte_del before delete on public.reportes_estado_inicial
  for each row execute function public.hu15_reporte_antes_delete();
drop trigger if exists hu15_reporte_trunc on public.reportes_estado_inicial;
create trigger hu15_reporte_trunc before truncate on public.reportes_estado_inicial
  for each statement execute function public.hu15_bloquear_truncate();
drop trigger if exists hu15_hallazgo_ins on public.reporte_hallazgos;
create trigger hu15_hallazgo_ins before insert on public.reporte_hallazgos
  for each row execute function public.hu15_hallazgo_antes_insert();
drop trigger if exists hu15_hallazgo_upd on public.reporte_hallazgos;
create trigger hu15_hallazgo_upd before update on public.reporte_hallazgos
  for each row execute function public.hu15_hallazgo_antes_update();
drop trigger if exists hu15_hallazgo_del on public.reporte_hallazgos;
create trigger hu15_hallazgo_del before delete on public.reporte_hallazgos
  for each row execute function public.hu15_hallazgo_antes_delete();
drop trigger if exists hu15_hallazgo_trunc on public.reporte_hallazgos;
create trigger hu15_hallazgo_trunc before truncate on public.reporte_hallazgos
  for each statement execute function public.hu15_bloquear_truncate();

-- 3. Funciones del backend -----------------------------------------------------------------
-- Crea el reporte v1 de una inspección INICIAL CERRADA (idempotente: si ya hay uno vigente, lo devuelve).
create or replace function public.hu15_crear_reporte(p_inspeccion_id uuid, p_ia_activa boolean)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_insp  public.inspecciones;
  v_rep   public.reportes_estado_inicial;
  v_creado boolean := false;
begin
  select * into v_insp from public.inspecciones i where i.id = p_inspeccion_id;
  if not found then
    raise exception 'Inspección inexistente' using errcode = 'H1508';
  end if;
  if v_insp.tipo::text <> 'inicial' or v_insp.estado <> 'cerrada' then
    raise exception 'La inspección inicial no está cerrada' using errcode = 'H1507';
  end if;
  select * into v_rep from public.reportes_estado_inicial r where r.inspeccion_id = p_inspeccion_id and r.estado <> 'reemplazado';
  if not found then
    insert into public.reportes_estado_inicial (inspeccion_id, servicio_id, version, estado, generado_por, motivo_manual)
    values (p_inspeccion_id, v_insp.servicio_id, 1,
            case when p_ia_activa then 'generando' else 'borrador_manual' end,
            case when p_ia_activa then 'ia' else 'manual' end,
            case when p_ia_activa then null else 'ia_apagada' end)
    on conflict do nothing
    returning * into v_rep;
    if found then
      v_creado := true;
    else
      -- Otra petición lo creó a la vez.
      select * into v_rep from public.reportes_estado_inicial r where r.inspeccion_id = p_inspeccion_id and r.estado <> 'reemplazado';
    end if;
  end if;
  return jsonb_build_object('id', v_rep.id, 'estado', v_rep.estado, 'version', v_rep.version, 'creado', v_creado);
end $function$;

-- «Reclama» el análisis con una actualización condicional: si dos barridos o dos instancias compiten, solo UNO gana.
-- Un reclamo sin terminar caduca pasados p_lease_segundos. Agotados los intentos, el reporte pasa solo a borrador manual.
create or replace function public.hu15_reclamar_reporte(p_reporte_id uuid, p_max_intentos integer, p_lease_segundos integer)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_intentos integer;
  v_estado   text;
begin
  update public.reportes_estado_inicial r
     set reclamado_at = now(), intentos = r.intentos + 1
   where r.id = p_reporte_id and r.estado = 'generando' and r.intentos < p_max_intentos
     and (r.reclamado_at is null or r.reclamado_at < now() - make_interval(secs => p_lease_segundos))
  returning r.intentos into v_intentos;
  if found then
    return jsonb_build_object('reclamado', true, 'intentos', v_intentos);
  end if;

  update public.reportes_estado_inicial r
     set estado = 'borrador_manual', generado_por = 'manual', motivo_manual = 'fallo_proveedor',
         analisis_parcial = exists (select 1 from public.reporte_hallazgos h where h.reporte_id = r.id)
   where r.id = p_reporte_id and r.estado = 'generando' and r.intentos >= p_max_intentos
     and (r.reclamado_at is null or r.reclamado_at < now() - make_interval(secs => p_lease_segundos));
  select r.estado into v_estado from public.reportes_estado_inicial r where r.id = p_reporte_id;
  if not found then
    raise exception 'Reporte inexistente' using errcode = 'H1508';
  end if;
  return jsonb_build_object('reclamado', false, 'estado', v_estado);
end $function$;

-- Agrega hallazgos de IA ya VALIDADOS por el backend y suma el consumo (llamadas y tokens) y los lotes completados (p_lotes = 1 al
-- terminar un lote bien, 0 si la llamada falló: así un reintento retoma solo los lotes que faltan).
create or replace function public.hu15_agregar_hallazgos_ia(p_reporte_id uuid, p_hallazgos jsonb, p_llamadas integer, p_tokens integer, p_lotes integer)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado text;
  v_n      integer := 0;
begin
  select r.estado into v_estado from public.reportes_estado_inicial r where r.id = p_reporte_id for update;
  if not found then
    raise exception 'Reporte inexistente' using errcode = 'H1508';
  end if;
  if v_estado <> 'generando' then
    raise exception 'El reporte ya no se está generando' using errcode = 'H1503';
  end if;
  insert into public.reporte_hallazgos (reporte_id, foto_id, tipo, zona_x, zona_y, zona_ancho, zona_alto, confianza, origen, estado, descripcion)
  select p_reporte_id, h.foto_id, h.tipo, h.zona_x, h.zona_y, h.zona_ancho, h.zona_alto, h.confianza, 'ia', 'propuesto', h.descripcion
    from jsonb_to_recordset(coalesce(p_hallazgos, '[]'::jsonb))
         as h(foto_id uuid, tipo text, zona_x numeric, zona_y numeric, zona_ancho numeric, zona_alto numeric, confianza numeric, descripcion text);
  get diagnostics v_n = row_count;
  update public.reportes_estado_inicial r
     set llamadas = r.llamadas + greatest(coalesce(p_llamadas, 0), 0), tokens = r.tokens + greatest(coalesce(p_tokens, 0), 0),
         lotes_completados = r.lotes_completados + greatest(coalesce(p_lotes, 0), 0)
   where r.id = p_reporte_id;
  return jsonb_build_object('insertados', v_n);
end $function$;

-- Termina el análisis: borrador_ia (todo bien) o borrador_manual (con el motivo y si quedó parcial). Idempotente.
create or replace function public.hu15_terminar_analisis(
  p_reporte_id     uuid,
  p_proveedor      text,
  p_modelo         text,
  p_version_prompt text,
  p_hash           text,
  p_motivo_manual  text,
  p_parcial        boolean
) returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado text;
begin
  select r.estado into v_estado from public.reportes_estado_inicial r where r.id = p_reporte_id for update;
  if not found then
    raise exception 'Reporte inexistente' using errcode = 'H1508';
  end if;
  if v_estado <> 'generando' then
    return jsonb_build_object('estado', v_estado, 'repetida', true);
  end if;
  update public.reportes_estado_inicial r
     set estado = case when p_motivo_manual is null then 'borrador_ia' else 'borrador_manual' end,
         generado_por = case when p_motivo_manual is null then 'ia' else 'manual' end,
         motivo_manual = p_motivo_manual,
         analisis_parcial = coalesce(p_parcial, false) and p_motivo_manual is not null,
         proveedor = p_proveedor, modelo = p_modelo, version_prompt = p_version_prompt, hash_respuesta = p_hash
   where r.id = p_reporte_id
  returning r.estado into v_estado;
  return jsonb_build_object('estado', v_estado, 'repetida', false);
end $function$;

-- El conductor envía el reporte: ninguno de sus hallazgos puede quedar «propuesto» (la IA propone, el conductor decide).
create or replace function public.hu15_enviar_reporte(p_reporte_id uuid, p_usuario uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rep       public.reportes_estado_inicial;
  v_pendientes integer;
begin
  select * into v_rep from public.reportes_estado_inicial r where r.id = p_reporte_id for update;
  -- Defensa en profundidad: p_usuario debe ser el conductor ASIGNADO al servicio del reporte. Si no, mismo error que «no existe»
  -- (H1508), para no revelar que el reporte existe (el backend lo traduce a 404).
  if not found or not exists (select 1 from public.servicios s join public.conductores c on c.id = s.conductor_id
                               where s.id = v_rep.servicio_id and c.user_id = p_usuario) then
    raise exception 'Reporte inexistente' using errcode = 'H1508';
  end if;
  if v_rep.estado = 'enviado_cliente' and v_rep.revisado_por is not distinct from p_usuario then
    return jsonb_build_object('estado', v_rep.estado, 'repetida', true);
  end if;
  if v_rep.estado not in ('borrador_ia', 'borrador_manual') then
    raise exception 'El reporte no se puede enviar en este estado' using errcode = 'H1503';
  end if;
  select count(*) into v_pendientes from public.reporte_hallazgos h where h.reporte_id = p_reporte_id and h.estado = 'propuesto';
  if v_pendientes > 0 then
    raise exception 'Quedan hallazgos sin revisar' using errcode = 'H1506', hint = v_pendientes::text;
  end if;
  -- Las marcas del cliente de una ronda anterior se limpian: el cliente revisa la versión nueva desde cero.
  update public.reporte_hallazgos h set no_coincide = false, comentario_cliente = null
   where h.reporte_id = p_reporte_id and (h.no_coincide or h.comentario_cliente is not null);
  update public.reportes_estado_inicial r
     set estado = 'enviado_cliente', enviado_at = now(), revisado_por = p_usuario, revisado_at = now()
   where r.id = p_reporte_id;
  return jsonb_build_object('estado', 'enviado_cliente', 'repetida', false);
end $function$;

-- El cliente responde: acepta (con o sin correcciones) o rechaza. Una sola operación, atómica e idempotente.
--   p_marcas:    [{"hallazgo_id": uuid, "no_coincide": bool, "comentario": text}]
--   p_agregados: [{"foto_id": uuid, "tipo": text, "zona_x": n, "zona_y": n, "zona_ancho": n, "zona_alto": n, "comentario": text}]
create or replace function public.hu15_responder_reporte(
  p_reporte_id uuid,
  p_usuario    uuid,
  p_aceptar    boolean,
  p_comentario text,
  p_marcas     jsonb,
  p_agregados  jsonb,
  p_max_rondas integer
) returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rep    public.reportes_estado_inicial;
  v_agr    integer := 0;
  v_corr   boolean;
  v_com    text := nullif(btrim(coalesce(p_comentario, '')), '');
begin
  select * into v_rep from public.reportes_estado_inicial r where r.id = p_reporte_id for update;
  -- Defensa en profundidad: p_usuario debe ser el CLIENTE dueño del servicio del reporte (H1508 si no, como «no existe»).
  if not found or not exists (select 1 from public.servicios s join public.clientes cl on cl.id = s.cliente_id
                               where s.id = v_rep.servicio_id and cl.user_id = p_usuario) then
    raise exception 'Reporte inexistente' using errcode = 'H1508';
  end if;
  if p_aceptar and v_rep.estado = 'aceptado' and v_rep.respondido_por is not distinct from p_usuario then
    return jsonb_build_object('resultado', 'aceptado', 'repetida', true, 'con_correcciones', coalesce(v_rep.con_correcciones, false));
  end if;
  if not p_aceptar and v_rep.estado = 'con_discrepancia' and v_rep.respondido_por is not distinct from p_usuario then
    return jsonb_build_object('resultado', 'con_discrepancia', 'repetida', true, 'con_correcciones', true);
  end if;
  if v_rep.estado <> 'enviado_cliente' then
    raise exception 'El reporte no está pendiente de respuesta' using errcode = 'H1503';
  end if;

  update public.reporte_hallazgos h
     set no_coincide = coalesce(m.no_coincide, false), comentario_cliente = nullif(btrim(coalesce(m.comentario, '')), '')
    from jsonb_to_recordset(coalesce(p_marcas, '[]'::jsonb)) as m(hallazgo_id uuid, no_coincide boolean, comentario text)
   where h.id = m.hallazgo_id and h.reporte_id = p_reporte_id and h.estado in ('confirmado', 'agregado_a_mano');

  insert into public.reporte_hallazgos (reporte_id, foto_id, tipo, zona_x, zona_y, zona_ancho, zona_alto, origen, estado, comentario, autor_id)
  select p_reporte_id, a.foto_id, a.tipo, a.zona_x, a.zona_y, a.zona_ancho, a.zona_alto, 'cliente', 'agregado_a_mano',
         nullif(btrim(coalesce(a.comentario, '')), ''), p_usuario
    from jsonb_to_recordset(coalesce(p_agregados, '[]'::jsonb))
         as a(foto_id uuid, tipo text, zona_x numeric, zona_y numeric, zona_ancho numeric, zona_alto numeric, comentario text);
  get diagnostics v_agr = row_count;

  v_corr := v_agr > 0 or v_com is not null
            or exists (select 1 from public.reporte_hallazgos h
                        where h.reporte_id = p_reporte_id and (h.no_coincide or h.comentario_cliente is not null));
  if p_aceptar then
    update public.reportes_estado_inicial r
       set estado = 'aceptado', respondido_por = p_usuario, respondido_at = now(),
           con_correcciones = v_corr, comentario_cliente = v_com, visto_conductor_at = null
     where r.id = p_reporte_id;
    return jsonb_build_object('resultado', 'aceptado', 'repetida', false, 'con_correcciones', v_corr);
  end if;
  if not v_corr then
    raise exception 'Para no aceptar indica qué no coincide o comenta' using errcode = 'H1505';
  end if;
  update public.reportes_estado_inicial r
     set estado = 'con_discrepancia', respondido_por = p_usuario, respondido_at = now(), con_correcciones = true,
         comentario_cliente = v_com, ronda = r.ronda + 1, visto_conductor_at = null,
         escalado_at = case when r.ronda + 1 >= p_max_rondas then coalesce(r.escalado_at, now()) else r.escalado_at end
   where r.id = p_reporte_id;
  return jsonb_build_object('resultado', 'con_discrepancia', 'repetida', false, 'con_correcciones', true);
end $function$;

-- El conductor ajusta una discrepancia: la versión anterior queda «reemplazado» y nace la siguiente como borrador (sin IA).
-- Lo que el cliente marcó o agregó vuelve a «propuesto» para que el conductor decida. Idempotente.
create or replace function public.hu15_ajustar_reporte(p_reporte_id uuid, p_usuario uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rep    public.reportes_estado_inicial;
  v_nuevo  uuid;
begin
  select * into v_rep from public.reportes_estado_inicial r where r.id = p_reporte_id for update;
  -- Defensa en profundidad: p_usuario debe ser el conductor ASIGNADO al servicio del reporte (H1508 si no, como «no existe»).
  if not found or not exists (select 1 from public.servicios s join public.conductores c on c.id = s.conductor_id
                               where s.id = v_rep.servicio_id and c.user_id = p_usuario) then
    raise exception 'Reporte inexistente' using errcode = 'H1508';
  end if;
  if v_rep.estado = 'reemplazado' then
    select r.id into v_nuevo from public.reportes_estado_inicial r
     where r.inspeccion_id = v_rep.inspeccion_id and r.version = v_rep.version + 1;
    return jsonb_build_object('id', v_nuevo, 'repetida', true);
  end if;
  if v_rep.estado <> 'con_discrepancia' then
    raise exception 'Solo se ajusta un reporte con discrepancia' using errcode = 'H1503';
  end if;

  perform set_config('hu15.copia', '1', true);
  update public.reportes_estado_inicial r set estado = 'reemplazado' where r.id = p_reporte_id;
  insert into public.reportes_estado_inicial (inspeccion_id, servicio_id, version, estado, generado_por, motivo_manual, ronda, escalado_at)
  values (v_rep.inspeccion_id, v_rep.servicio_id, v_rep.version + 1, 'borrador_manual', 'manual', 'ajuste_discrepancia', v_rep.ronda, v_rep.escalado_at)
  returning id into v_nuevo;
  insert into public.reporte_hallazgos (reporte_id, foto_id, tipo, zona_x, zona_y, zona_ancho, zona_alto, confianza, origen, estado,
                                        descripcion, comentario, no_coincide, comentario_cliente, autor_id)
  select v_nuevo, h.foto_id, h.tipo, h.zona_x, h.zona_y, h.zona_ancho, h.zona_alto, h.confianza, h.origen,
         case when h.origen = 'cliente' or h.no_coincide then 'propuesto' else h.estado end,
         h.descripcion, h.comentario, h.no_coincide, h.comentario_cliente, h.autor_id
    from public.reporte_hallazgos h
   where h.reporte_id = p_reporte_id and h.estado <> 'descartado';
  perform set_config('hu15.copia', '', true);
  return jsonb_build_object('id', v_nuevo, 'repetida', false);
end $function$;

-- Permisos: solo el backend. Supabase concede EXECUTE por defecto a anon y authenticated en las funciones nuevas.
revoke all on function public.hu15_crear_reporte(uuid, boolean) from public, anon, authenticated;
revoke all on function public.hu15_reclamar_reporte(uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.hu15_agregar_hallazgos_ia(uuid, jsonb, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.hu15_terminar_analisis(uuid, text, text, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.hu15_enviar_reporte(uuid, uuid) from public, anon, authenticated;
revoke all on function public.hu15_responder_reporte(uuid, uuid, boolean, text, jsonb, jsonb, integer) from public, anon, authenticated;
revoke all on function public.hu15_ajustar_reporte(uuid, uuid) from public, anon, authenticated;
grant execute on function public.hu15_crear_reporte(uuid, boolean) to service_role;
grant execute on function public.hu15_reclamar_reporte(uuid, integer, integer) to service_role;
grant execute on function public.hu15_agregar_hallazgos_ia(uuid, jsonb, integer, integer, integer) to service_role;
grant execute on function public.hu15_terminar_analisis(uuid, text, text, text, text, text, boolean) to service_role;
grant execute on function public.hu15_enviar_reporte(uuid, uuid) to service_role;
grant execute on function public.hu15_responder_reporte(uuid, uuid, boolean, text, jsonb, jsonb, integer) to service_role;
grant execute on function public.hu15_ajustar_reporte(uuid, uuid) to service_role;

-- Las funciones de trigger no se llaman como funciones normales: se les quita el EXECUTE por defecto.
revoke execute on function public.hu15_reporte_antes_insert() from public, anon, authenticated;
revoke execute on function public.hu15_reporte_antes_update() from public, anon, authenticated;
revoke execute on function public.hu15_reporte_antes_delete() from public, anon, authenticated;
revoke execute on function public.hu15_hallazgo_antes_insert() from public, anon, authenticated;
revoke execute on function public.hu15_hallazgo_antes_update() from public, anon, authenticated;
revoke execute on function public.hu15_hallazgo_antes_delete() from public, anon, authenticated;
revoke execute on function public.hu15_bloquear_truncate() from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
