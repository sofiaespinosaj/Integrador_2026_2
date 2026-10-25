-- ============================================================
-- HU19 · MIGRACIÓN D · validación del cliente, resolución del administrador, señal de cobro y métricas   (EJECUTADA por Sofía el 2026-10-24)
--
-- Qué hace (19-B; todo nuevo salvo el CHECK de notificaciones.tipo):
--   1. hu19_responder_reporte(p_reporte_id, p_usuario, p_decision, p_comentario, p_marcas): el CLIENTE DUEÑO valida o registra su desacuerdo.
--        «validar» → validado_cliente · «desacuerdo» → con_desacuerdo (comentario obligatorio, H1906) y escalado_at (lo pone el trigger de la A).
--        UNA sola respuesta: repetir la misma decisión es idempotente; otra decisión distinta → H1910. Las marcas (diferencias que el cliente señala,
--        con comentario opcional) se escriben ANTES de cambiar el estado, mientras el reporte sigue «confirmado_conductor».
--   2. hu19_resolver_desacuerdo(p_reporte_id, p_admin, p_motivo): el ADMINISTRADOR (debe existir en `administradores`, H1910) resuelve un desacuerdo
--        con un motivo de 10 a 500 caracteres (H1906): con_desacuerdo → resuelto_admin. Idempotente.
--   3. hu19_senal_cobro(p_servicio_id): contrato de solo lectura con HU21 (design §12): estado del reporte, hora de la entrega, rol que entregó,
--        `entregado_por_bypass` y `cobro_habilitado` (ESTRICTO: reporte validado o resuelto Y vehículo entregado).
--   4. hu19_metricas_servicio(p_servicio_id): detalle para el administrador (tiempos de respuesta y de resolución, cuántas diferencias confirmó,
--        corrigió, descartó o agregó el conductor, porcentaje de la IA frente al final, consumo).
--   5. Amplía el CHECK de public.notificaciones.tipo con cuatro tipos nuevos (comparativo_confirmado, comparativo_validado, comparativo_desacuerdo,
--        comparativo_resuelto), con el mismo patrón de la migración F de HU15. No toca filas, permisos, políticas, triggers ni Realtime.
-- Todas las funciones: SECURITY DEFINER, search_path fijo, EXECUTE solo para service_role. Las horas las ponen los triggers de la A.
-- SQLSTATE: H1903 estado no permite · H1904 dato no permitido · H1906 falta el comentario o el motivo (hint = «comentario» o «motivo») ·
--   H1908 reporte inexistente o que no es del usuario (igual que «no existe») · H1909 diferencia que no corresponde · H1910 decisión ya registrada
--   o actor que no es administrador.
-- Qué NO toca: cambiar_estado_servicio (la E, de última), anonimizar_cuenta, tablas de otras HU (salvo el CHECK de notificaciones).
-- Guardia: se detiene si faltan la migración A o B, `notificaciones`, `administradores` o `historial_estados`, o si el CHECK de notificaciones.tipo
--   admite un tipo que no conocemos (otra HU lo amplió: no se lo quitamos). Se puede repetir (create or replace; el CHECK se reconstruye igual).
-- Verificación: sql/D-verificar.sql · Reversa: sql/D-reversa.sql
-- ============================================================
begin;

do $$
declare
  v_def text;
  v_tipo text;
  v_conocidos text[] := array['reporte_enviado', 'reporte_no_aceptado', 'reporte_aceptado',
                              'comparativo_confirmado', 'comparativo_validado', 'comparativo_desacuerdo', 'comparativo_resuelto'];
begin
  if to_regclass('public.reportes_comparativos') is null or to_regclass('public.comparativo_angulos') is null or to_regclass('public.comparativo_diferencias') is null then
    raise exception 'Ejecuta primero la migración A (faltan las tablas del reporte comparativo)';
  end if;
  if to_regprocedure('public.hu19_confirmar_reporte(uuid, uuid)') is null or to_regprocedure('public.hu19_es_conductor_del(uuid, uuid)') is null then
    raise exception 'Ejecuta primero la migración B (faltan las funciones hu19_*)';
  end if;
  if to_regclass('public.notificaciones') is null then
    raise exception 'Falta la tabla notificaciones (migraciones E y F de la HU15)';
  end if;
  if to_regclass('public.administradores') is null or to_regclass('public.historial_estados') is null then
    raise exception 'Faltan las tablas administradores o historial_estados';
  end if;
  select pg_get_constraintdef(c.oid) into v_def
    from pg_constraint c where c.conrelid = 'public.notificaciones'::regclass and c.conname = 'notificaciones_tipo_check';
  if v_def is null then
    raise exception 'No existe la restricción notificaciones_tipo_check: no se continúa';
  end if;
  for v_tipo in select (regexp_matches(v_def, '''([a-z_]+)''', 'g'))[1] loop
    if not (v_tipo = any (v_conocidos)) then
      raise exception 'notificaciones_tipo_check ya admite un tipo desconocido («%»): otra HU lo amplió; no se continúa para no quitárselo', v_tipo;
    end if;
  end loop;
end $$;

-- 1. El cliente responde -----------------------------------------------------------------------------------
-- p_decision: 'validar' | 'desacuerdo'. p_marcas: arreglo JSON [{"diferencia_id": uuid, "comentario": text|null}, …] (puede venir nulo o vacío).
create or replace function public.hu19_responder_reporte(
  p_reporte_id uuid,
  p_usuario    uuid,
  p_decision   text,
  p_comentario text,
  p_marcas     jsonb
) returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rep        public.reportes_comparativos;
  v_previa     text;
  v_comentario text := nullif(btrim(coalesce(p_comentario, '')), '');
  v_marca      jsonb;
  v_dif_id     uuid;
  v_texto      text;
  v_marcadas   integer := 0;
  v_obs        boolean;
  v_nuevo      text;
begin
  select * into v_rep from public.reportes_comparativos r where r.id = p_reporte_id for update;
  -- Inexistente, o el usuario no es el cliente dueño del servicio: el MISMO error (no se revela que existe).
  if not found or not exists (
       select 1 from public.servicios s join public.clientes c on c.id = s.cliente_id
        where s.id = v_rep.servicio_id and p_usuario is not null and c.user_id = p_usuario) then
    raise exception 'Reporte inexistente' using errcode = 'H1908';
  end if;
  if p_decision is null or p_decision not in ('validar', 'desacuerdo') then
    raise exception 'Decisión no válida' using errcode = 'H1904';
  end if;
  -- El cliente no ve borradores ni reportes en generación: para él no existen todavía.
  if v_rep.estado in ('generando', 'borrador_ia', 'borrador_manual') then
    raise exception 'Reporte inexistente' using errcode = 'H1908';
  end if;

  -- Una sola respuesta: la misma decisión es idempotente; otra distinta, no.
  v_previa := case v_rep.estado when 'validado_cliente' then 'validar' when 'con_desacuerdo' then 'desacuerdo' when 'resuelto_admin' then 'desacuerdo' end;
  if v_previa is not null then
    if v_previa = p_decision then
      return jsonb_build_object('estado', v_rep.estado, 'repetida', true, 'con_observaciones', v_rep.con_observaciones);
    end if;
    raise exception 'Ya hay una respuesta registrada para este reporte' using errcode = 'H1910';
  end if;
  if v_rep.estado <> 'confirmado_conductor' then
    raise exception 'El reporte no admite respuesta en estado %', v_rep.estado using errcode = 'H1903';
  end if;

  if p_decision = 'desacuerdo' and v_comentario is null then
    raise exception 'Para no estar de acuerdo se necesita un comentario' using errcode = 'H1906', hint = 'comentario';
  end if;

  -- Las marcas del cliente: solo diferencias VIGENTES de este reporte (las que el conductor dejó como reales). Se escriben mientras el reporte
  -- sigue «confirmado_conductor» (el trigger de la diferencia solo lo permite en ese estado).
  if p_marcas is not null and jsonb_typeof(p_marcas) <> 'array' then
    raise exception 'Las marcas deben ser un arreglo' using errcode = 'H1904';
  end if;
  for v_marca in select * from jsonb_array_elements(coalesce(p_marcas, '[]'::jsonb)) loop
    begin
      v_dif_id := (v_marca ->> 'diferencia_id')::uuid;
    exception when others then
      raise exception 'Identificador de diferencia no válido' using errcode = 'H1909';
    end;
    v_texto := nullif(btrim(coalesce(v_marca ->> 'comentario', '')), '');
    update public.comparativo_diferencias d
       set marca_cliente = true, comentario_cliente = v_texto
     where d.id = v_dif_id and d.reporte_id = p_reporte_id and d.estado in ('confirmada', 'corregida', 'agregada_a_mano');
    if not found then
      raise exception 'La diferencia no corresponde a este reporte' using errcode = 'H1909';
    end if;
    v_marcadas := v_marcadas + 1;
  end loop;

  v_nuevo := case p_decision when 'validar' then 'validado_cliente' else 'con_desacuerdo' end;
  -- «Con observaciones»: validó pero dejó un comentario o señaló diferencias. Un desacuerdo siempre las tiene.
  v_obs := p_decision = 'desacuerdo' or v_comentario is not null or v_marcadas > 0;
  update public.reportes_comparativos r
     set estado = v_nuevo, respondido_por = p_usuario, con_observaciones = v_obs, comentario_cliente = v_comentario
   where r.id = p_reporte_id;
  return jsonb_build_object('estado', v_nuevo, 'repetida', false, 'con_observaciones', v_obs, 'marcas', v_marcadas);
end $function$;

-- 2. El administrador resuelve el desacuerdo ----------------------------------------------------------------
create or replace function public.hu19_resolver_desacuerdo(
  p_reporte_id uuid,
  p_admin      uuid,
  p_motivo     text
) returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rep    public.reportes_comparativos;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  if p_admin is null or not exists (select 1 from public.administradores a where a.user_id = p_admin) then
    raise exception 'Solo un administrador puede resolver un desacuerdo' using errcode = 'H1910';
  end if;
  select * into v_rep from public.reportes_comparativos r where r.id = p_reporte_id for update;
  if not found then
    raise exception 'Reporte inexistente' using errcode = 'H1908';
  end if;
  if v_rep.estado = 'resuelto_admin' then
    return jsonb_build_object('estado', v_rep.estado, 'repetida', true);
  end if;
  if v_rep.estado <> 'con_desacuerdo' then
    raise exception 'Solo se resuelve un reporte con desacuerdo (estado actual: %)', v_rep.estado using errcode = 'H1903';
  end if;
  if char_length(v_motivo) < 10 or char_length(v_motivo) > 500 then
    raise exception 'El motivo debe tener entre 10 y 500 caracteres' using errcode = 'H1906', hint = 'motivo';
  end if;
  update public.reportes_comparativos r
     set estado = 'resuelto_admin', resuelto_por = p_admin, motivo_resolucion = v_motivo
   where r.id = p_reporte_id;
  return jsonb_build_object('estado', 'resuelto_admin', 'repetida', false);
end $function$;

-- 3. Contrato con HU21: la señal de cobro (design §12) ---------------------------------------------------------
-- Una fila SIEMPRE (servicio inexistente o sin reporte ⇒ reporte_estado = 'sin_reporte' y cobro_habilitado = false; nunca error).
-- El bypass del administrador es informativo: NO cambia cobro_habilitado, que exige reporte validado o resuelto Y vehículo entregado.
create or replace function public.hu19_senal_cobro(p_servicio_id uuid)
 returns table (
   servicio_id          uuid,
   reporte_estado       text,
   reporte_resuelto_at  timestamptz,
   vehiculo_entregado_at timestamptz,
   entregado_por_rol    text,
   entregado_por_bypass boolean,
   cobro_habilitado     boolean
 )
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select p_servicio_id,
         coalesce(r.estado, 'sin_reporte'),
         case r.estado when 'validado_cliente' then r.respondido_at when 'resuelto_admin' then r.resuelto_at end,
         h.created_at,
         h.rol,
         case when h.created_at is null then null else coalesce(h.rol = 'admin' and h.motivo is not null, false) end,
         coalesce(r.estado in ('validado_cliente', 'resuelto_admin'), false)
           and coalesce(s.estado in ('vehiculo_entregado', 'servicio_finalizado'), false)
           and h.created_at is not null
    from (select 1) uno
    left join public.servicios s on s.id = p_servicio_id
    left join public.reportes_comparativos r on r.servicio_id = p_servicio_id
    left join lateral (
      select he.created_at, he.rol, he.motivo
        from public.historial_estados he
       where he.servicio_id = p_servicio_id and he.estado = 'vehiculo_entregado'
       order by he.created_at desc
       limit 1
    ) h on true;
$function$;

-- 4. Métricas del servicio para el administrador (design §10) -----------------------------------------------------------
create or replace function public.hu19_metricas_servicio(p_servicio_id uuid)
 returns jsonb
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select coalesce((
    select jsonb_build_object(
      'reporte_id', r.id,
      'estado', r.estado,
      'generado_por', r.generado_por,
      'motivo_manual', r.motivo_manual,
      'analisis_parcial', r.analisis_parcial,
      'sin_base_preexistentes', r.sin_base_preexistentes,
      'proveedor', r.proveedor,
      'modelo', r.modelo,
      'version_prompt', r.version_prompt,
      'llamadas', r.llamadas,
      'tokens', r.tokens,
      'porcentaje_ia', r.porcentaje_ia,
      'porcentaje_final', r.porcentaje_final,
      'angulos_exigidos', r.angulos_exigidos,
      'angulos_comparables', r.angulos_comparables,
      'angulos_con_cambios', r.angulos_con_cambios,
      'con_observaciones', r.con_observaciones,
      'confirmado_at', r.confirmado_at,
      'respondido_at', r.respondido_at,
      'escalado_at', r.escalado_at,
      'resuelto_at', r.resuelto_at,
      'motivo_resolucion', r.motivo_resolucion,
      -- Tiempos en segundos (null si aún no ocurre el segundo hito).
      'segundos_hasta_respuesta', case when r.respondido_at is not null and r.confirmado_at is not null
                                       then round(extract(epoch from (r.respondido_at - r.confirmado_at)))::bigint end,
      'segundos_hasta_resolucion', case when r.resuelto_at is not null and r.escalado_at is not null
                                        then round(extract(epoch from (r.resuelto_at - r.escalado_at)))::bigint end,
      'diferencias', (
        select jsonb_build_object(
          'propuestas_ia',     count(*) filter (where d.origen = 'ia'),
          'confirmadas',       count(*) filter (where d.estado = 'confirmada'),
          'corregidas',        count(*) filter (where d.estado = 'corregida'),
          'descartadas',       count(*) filter (where d.estado = 'descartada'),
          'agregadas_a_mano',  count(*) filter (where d.estado = 'agregada_a_mano'),
          'preexistentes',     count(*) filter (where d.categoria = 'preexistente'),
          'danos_nuevos',      count(*) filter (where d.categoria = 'dano_nuevo'),
          'alteraciones_pintura', count(*) filter (where d.categoria = 'alteracion_pintura'),
          'marcadas_por_cliente', count(*) filter (where d.marca_cliente))
          from public.comparativo_diferencias d where d.reporte_id = r.id)
    )
    from public.reportes_comparativos r where r.servicio_id = p_servicio_id
  ), jsonb_build_object('reporte_id', null));
$function$;

-- 5. Permisos: solo el backend (service_role) ---------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.hu19_responder_reporte(uuid, uuid, text, text, jsonb)',
    'public.hu19_resolver_desacuerdo(uuid, uuid, text)',
    'public.hu19_senal_cobro(uuid)',
    'public.hu19_metricas_servicio(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- 6. Notificaciones: cuatro tipos nuevos (el CHECK se reconstruye con los tres de HU15 y los cuatro de HU19) ------------------
alter table public.notificaciones drop constraint if exists notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check
  check (tipo in ('reporte_enviado', 'reporte_no_aceptado', 'reporte_aceptado',
                  'comparativo_confirmado', 'comparativo_validado', 'comparativo_desacuerdo', 'comparativo_resuelto'));

notify pgrst, 'reload schema';

commit;
