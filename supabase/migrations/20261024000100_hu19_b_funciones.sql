-- ============================================================
-- HU19 · MIGRACIÓN B de 5 (19-A) · funciones del reporte comparativo y de la auditoría del conductor   (EJECUTADA por Sofía el 2026-10-23)
--
-- Qué hace (todo nuevo, solo funciones hu19_*; no modifica ninguna tabla, función ni trigger existente):
--   · hu19_crear_reporte            crea (idempotente) el reporte de un servicio con la final cerrada: instantánea por ángulo de hu18_comparativo_final.
--   · hu19_reclamar_reporte / hu19_registrar_angulo / hu19_fallar_angulo / hu19_sumar_consumo / hu19_terminar_analisis   el análisis asíncrono (patrón hu15_*).
--   · hu19_auditar_diferencia / hu19_agregar_diferencia / hu19_marcar_angulo / hu19_marcar_angulos_sin_diferencias / hu19_confirmar_reporte   la auditoría del conductor.
--   · hu19_sugerir_preexistentes / hu19_pares_reporte / hu19_pendientes_de_creacion / hu19_es_conductor_del   lecturas para el backend.
-- Todas SECURITY DEFINER, search_path fijo, EXECUTE solo para service_role. Las horas las ponen los triggers de la migración A (clock_timestamp()).
-- «Preexistente»: solo el CONDUCTOR enlaza una diferencia a un hallazgo del reporte inicial ACEPTADO de este servicio y del MISMO ángulo (H1909); la IA no.
-- SQLSTATE (clase «H19»): H1903 estado no permite · H1904 cambio no permitido · H1905 quedan diferencias propuestas o ángulos sin marca (hint = JSON con lo que falta)
--   · H1907 final no cerrada / servicio fuera de en_camino_regreso · H1908 reporte, diferencia o servicio inexistente o que no es del usuario (igual que «no existe»)
--   · H1909 ángulo, foto u hallazgo que no corresponde. (H1901, H1902 los lanzan los triggers de la A; H1906 y H1910 las funciones de la D.)
-- Qué NO toca: hu13_*, hu15_*, hu18_*, anonimizar_cuenta, cambiar_estado_servicio.
-- Guardia: se detiene si falta la migración A. Se puede repetir (create or replace; solo nombres hu19_*).
-- Verificación: sql/B-verificar.sql y sql/prueba-ejecutable.sql · Reversa: sql/B-reversa.sql
-- ============================================================
begin;

do $$
begin
  if to_regclass('public.reportes_comparativos') is null or to_regclass('public.comparativo_angulos') is null or to_regclass('public.comparativo_diferencias') is null then
    raise exception 'Ejecuta primero la migración A (faltan las tablas del reporte comparativo)';
  end if;
  if to_regprocedure('public.hu18_comparativo_final(uuid, text[])') is null then
    raise exception 'Falta hu18_comparativo_final (HU18)';
  end if;
end $$;

-- 0. ¿Es este usuario el conductor ASIGNADO al servicio? (defensa en profundidad de todas las escrituras del conductor) --------------
create or replace function public.hu19_es_conductor_del(p_servicio_id uuid, p_usuario uuid)
 returns boolean
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select p_usuario is not null and exists (select 1 from public.servicios s join public.conductores c on c.id = s.conductor_id
                                            where s.id = p_servicio_id and c.user_id = p_usuario);
$function$;

-- 1. Crear el reporte --------------------------------------------------------------------------------
--   p_angulos:   los ángulos de la plantilla v1 (el backend los pasa; aquí no se escribe ningún identificador).
--   p_ia_activa: ya incluye la decisión por cuenta (COMPARATIVO_IA_CLIENTES_PERMITIDOS) tomada por el backend. Falso ⇒ borrador_manual / ia_apagada.
-- Devuelve {id, estado, creado, sin_comparacion}. Cero filas de hu18_comparativo_final (final no cerrada o inexistente) ⇒ {sin_comparacion: true} y NO crea nada.
create or replace function public.hu19_crear_reporte(p_servicio_id uuid, p_angulos text[], p_ia_activa boolean)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_serv     public.servicios;
  v_rep      public.reportes_comparativos;
  v_ini      uuid;
  v_fin      uuid;
  v_inicial  uuid;
  v_filas    integer;
  v_comparables integer;
  v_ia       boolean;
begin
  select * into v_rep from public.reportes_comparativos r where r.servicio_id = p_servicio_id;
  if found then
    return jsonb_build_object('id', v_rep.id, 'estado', v_rep.estado, 'creado', false, 'sin_comparacion', false);
  end if;

  select * into v_serv from public.servicios s where s.id = p_servicio_id;
  if not found then
    raise exception 'Servicio inexistente' using errcode = 'H1908';
  end if;
  if v_serv.estado::text <> 'en_camino_regreso' then
    raise exception 'El servicio no está en camino de regreso' using errcode = 'H1907';
  end if;

  select i.id into v_ini from public.inspecciones i where i.servicio_id = p_servicio_id and i.tipo::text = 'inicial' and i.estado = 'cerrada';
  select i.id into v_fin from public.inspecciones i where i.servicio_id = p_servicio_id and i.tipo::text = 'final' and i.estado = 'cerrada';
  select count(*), count(*) filter (where c.resultado = 'comparable') into v_filas, v_comparables
    from public.hu18_comparativo_final(p_servicio_id, coalesce(p_angulos, '{}'::text[])) c;
  -- Sin final cerrada (bypass del administrador) o sin inicial: «sin comparación». Nunca falla.
  if v_fin is null or v_ini is null or v_filas = 0 then
    return jsonb_build_object('id', null, 'estado', null, 'creado', false, 'sin_comparacion', true);
  end if;

  select ri.id into v_inicial from public.reportes_estado_inicial ri where ri.inspeccion_id = v_ini and ri.estado = 'aceptado';
  v_ia := coalesce(p_ia_activa, false) and v_comparables > 0;

  insert into public.reportes_comparativos (servicio_id, inspeccion_inicial_id, inspeccion_final_id, reporte_inicial_id, sin_base_preexistentes, estado, generado_por, motivo_manual)
  values (p_servicio_id, v_ini, v_fin, v_inicial, v_inicial is null,
          case when v_ia then 'generando' else 'borrador_manual' end,
          case when v_ia then 'ia' else 'manual' end,
          case when v_ia then null else 'ia_apagada' end)
  on conflict (servicio_id) do nothing
  returning * into v_rep;
  if not found then
    -- Otra petición lo creó a la vez.
    select * into v_rep from public.reportes_comparativos r where r.servicio_id = p_servicio_id;
    return jsonb_build_object('id', v_rep.id, 'estado', v_rep.estado, 'creado', false, 'sin_comparacion', false);
  end if;

  insert into public.comparativo_angulos (reporte_id, angulo, resultado, foto_inicial_id, foto_final_id, excepcion_motivo, estado_ia)
  select v_rep.id, c.angulo, c.resultado, c.foto_inicial_id, c.foto_final_id, c.excepcion_motivo,
         case when v_ia and c.resultado = 'comparable' then 'pendiente' else 'no_aplica' end
    from public.hu18_comparativo_final(p_servicio_id, coalesce(p_angulos, '{}'::text[])) c;

  return jsonb_build_object('id', v_rep.id, 'estado', v_rep.estado, 'creado', true, 'sin_comparacion', false);
end $function$;

-- 2. El análisis asíncrono (patrón hu15_*) ------------------------------------------------------------
-- «Reclama» el análisis con una actualización condicional: si dos barridos o dos instancias compiten, solo UNO gana. Un reclamo sin terminar caduca
-- pasados p_lease_segundos. Agotados los intentos, el reporte pasa solo a borrador manual conservando lo ya detectado.
create or replace function public.hu19_reclamar_reporte(p_reporte_id uuid, p_max_intentos integer, p_lease_segundos integer)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_intentos integer;
  v_estado   text;
begin
  update public.reportes_comparativos r
     set reclamado_at = clock_timestamp(), intentos = r.intentos + 1
   where r.id = p_reporte_id and r.estado = 'generando' and r.intentos < p_max_intentos
     and (r.reclamado_at is null or r.reclamado_at < clock_timestamp() - make_interval(secs => p_lease_segundos))
  returning r.intentos into v_intentos;
  if found then
    return jsonb_build_object('reclamado', true, 'intentos', v_intentos);
  end if;

  update public.reportes_comparativos r
     set estado = 'borrador_manual', generado_por = 'manual', motivo_manual = 'fallo_proveedor',
         analisis_parcial = exists (select 1 from public.comparativo_diferencias d where d.reporte_id = r.id)
   where r.id = p_reporte_id and r.estado = 'generando' and r.intentos >= p_max_intentos
     and (r.reclamado_at is null or r.reclamado_at < clock_timestamp() - make_interval(secs => p_lease_segundos));
  select r.estado into v_estado from public.reportes_comparativos r where r.id = p_reporte_id;
  if not found then
    raise exception 'Reporte inexistente' using errcode = 'H1908';
  end if;
  return jsonb_build_object('reclamado', false, 'estado', v_estado);
end $function$;

-- Libera el reclamo (un fallo inesperado del backend): otro barrido lo retoma.
create or replace function public.hu19_liberar_reclamo(p_reporte_id uuid)
 returns void
 language sql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
  update public.reportes_comparativos r set reclamado_at = null where r.id = p_reporte_id and r.estado = 'generando';
$function$;

-- Suma consumo de una llamada que falló pero se reintentará (la llamada también cuesta).
create or replace function public.hu19_sumar_consumo(p_reporte_id uuid, p_llamadas integer, p_tokens integer)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
begin
  update public.reportes_comparativos r
     set llamadas = r.llamadas + greatest(coalesce(p_llamadas, 0), 0), tokens = r.tokens + greatest(coalesce(p_tokens, 0), 0)
   where r.id = p_reporte_id and r.estado = 'generando';
  if not found then
    raise exception 'El reporte ya no se está generando' using errcode = 'H1903';
  end if;
end $function$;

-- Guarda las diferencias de IA ya VALIDADAS por el backend de UN ángulo y suma el consumo. Idempotente por ángulo.
--   p_diferencias: [{"tipo": text, "confianza": n, "descripcion": text}]
create or replace function public.hu19_registrar_angulo(p_reporte_id uuid, p_angulo text, p_diferencias jsonb, p_llamadas integer, p_tokens integer, p_hash text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado text;
  v_ang    public.comparativo_angulos;
  v_n      integer;
begin
  select r.estado into v_estado from public.reportes_comparativos r where r.id = p_reporte_id for update;
  if v_estado is null then
    raise exception 'Reporte inexistente' using errcode = 'H1908';
  end if;
  if v_estado <> 'generando' then
    raise exception 'El reporte ya no se está generando' using errcode = 'H1903';
  end if;
  select * into v_ang from public.comparativo_angulos a where a.reporte_id = p_reporte_id and a.angulo = p_angulo;
  if not found or v_ang.resultado <> 'comparable' then
    raise exception 'El ángulo no es comparable en este reporte' using errcode = 'H1909';
  end if;
  if v_ang.estado_ia = 'analizado' then
    return jsonb_build_object('repetido', true);
  end if;

  insert into public.comparativo_diferencias (reporte_id, angulo_id, origen, tipo_ia, confianza, descripcion_ia, estado)
  select p_reporte_id, v_ang.id, 'ia', d.tipo, d.confianza, d.descripcion, 'propuesta'
    from jsonb_to_recordset(coalesce(p_diferencias, '[]'::jsonb)) as d(tipo text, confianza numeric, descripcion text);
  get diagnostics v_n = row_count;

  update public.comparativo_angulos a
     set estado_ia = 'analizado', llamadas = a.llamadas + greatest(coalesce(p_llamadas, 0), 0), tokens = a.tokens + greatest(coalesce(p_tokens, 0), 0), hash_respuesta = p_hash
   where a.id = v_ang.id;
  update public.reportes_comparativos r
     set llamadas = r.llamadas + greatest(coalesce(p_llamadas, 0), 0), tokens = r.tokens + greatest(coalesce(p_tokens, 0), 0)
   where r.id = p_reporte_id;
  return jsonb_build_object('repetido', false, 'diferencias', v_n);
end $function$;

-- Un ángulo que agotó sus intentos: queda «fallido» y el conductor lo resuelve a mano.
create or replace function public.hu19_fallar_angulo(p_reporte_id uuid, p_angulo text, p_llamadas integer, p_tokens integer)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado text;
begin
  select r.estado into v_estado from public.reportes_comparativos r where r.id = p_reporte_id for update;
  if v_estado is null then
    raise exception 'Reporte inexistente' using errcode = 'H1908';
  end if;
  if v_estado <> 'generando' then
    raise exception 'El reporte ya no se está generando' using errcode = 'H1903';
  end if;
  update public.comparativo_angulos a
     set estado_ia = 'fallido', llamadas = a.llamadas + greatest(coalesce(p_llamadas, 0), 0), tokens = a.tokens + greatest(coalesce(p_tokens, 0), 0)
   where a.reporte_id = p_reporte_id and a.angulo = p_angulo and a.resultado = 'comparable' and a.estado_ia <> 'analizado';
  if not found then
    raise exception 'El ángulo no es comparable en este reporte' using errcode = 'H1909';
  end if;
  update public.reportes_comparativos r
     set llamadas = r.llamadas + greatest(coalesce(p_llamadas, 0), 0), tokens = r.tokens + greatest(coalesce(p_tokens, 0), 0)
   where r.id = p_reporte_id;
end $function$;

-- Termina el análisis: borrador_ia (con análisis parcial si algún ángulo quedó sin analizar) o borrador_manual (con motivo). Idempotente.
create or replace function public.hu19_terminar_analisis(p_reporte_id uuid, p_proveedor text, p_modelo text, p_version_prompt text, p_motivo_manual text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rep       public.reportes_comparativos;
  v_analizados integer;
  v_sin_analizar integer;
  v_c         integer;
  v_n         integer;
  v_pct       numeric(5, 2);
  v_manual    text;
begin
  select * into v_rep from public.reportes_comparativos r where r.id = p_reporte_id for update;
  if not found then
    raise exception 'Reporte inexistente' using errcode = 'H1908';
  end if;
  if v_rep.estado <> 'generando' then
    return jsonb_build_object('estado', v_rep.estado, 'repetida', true);
  end if;
  if p_motivo_manual is not null and p_motivo_manual not in ('ia_apagada', 'fallo_proveedor', 'tiempo_agotado', 'tope_excedido', 'salida_invalida') then
    raise exception 'Motivo manual no válido' using errcode = 'H1904';
  end if;

  select count(*) filter (where a.estado_ia = 'analizado'), count(*) filter (where a.estado_ia in ('pendiente', 'fallido'))
    into v_analizados, v_sin_analizar
    from public.comparativo_angulos a where a.reporte_id = p_reporte_id and a.resultado = 'comparable';
  v_manual := coalesce(p_motivo_manual, case when v_analizados = 0 then 'fallo_proveedor' end);

  -- Lo que no se analizó queda «fallido» (el conductor lo resuelve a mano).
  update public.comparativo_angulos a set estado_ia = 'fallido'
   where a.reporte_id = p_reporte_id and a.resultado = 'comparable' and a.estado_ia = 'pendiente';

  if v_manual is not null then
    update public.reportes_comparativos r
       set estado = 'borrador_manual', generado_por = 'manual', motivo_manual = v_manual,
           analisis_parcial = (v_analizados > 0), proveedor = p_proveedor, modelo = p_modelo, version_prompt = p_version_prompt
     where r.id = p_reporte_id;
    return jsonb_build_object('estado', 'borrador_manual', 'repetida', false, 'motivo_manual', v_manual);
  end if;

  -- Porcentaje CRUDO de la IA: comparables sin ninguna diferencia propuesta / comparables.
  select count(*), count(*) filter (where exists (select 1 from public.comparativo_diferencias d where d.angulo_id = a.id and d.origen = 'ia'))
    into v_c, v_n from public.comparativo_angulos a where a.reporte_id = p_reporte_id and a.resultado = 'comparable';
  v_pct := case when v_c = 0 then null else round(100.0 * (v_c - v_n) / v_c, 1) end;
  update public.reportes_comparativos r
     set estado = 'borrador_ia', analisis_parcial = (v_sin_analizar > 0), porcentaje_ia = v_pct,
         proveedor = p_proveedor, modelo = p_modelo, version_prompt = p_version_prompt
   where r.id = p_reporte_id;
  return jsonb_build_object('estado', 'borrador_ia', 'repetida', false, 'analisis_parcial', v_sin_analizar > 0);
end $function$;

-- 3. Auditoría del conductor ------------------------------------------------------------------------
-- Valida que el hallazgo del reporte inicial se pueda enlazar: del reporte inicial ACEPTADO de ESTE servicio, confirmado o agregado a mano, y de una foto
-- del MISMO ángulo (H1909).
create or replace function public.hu19_hallazgo_enlazable(p_reporte_id uuid, p_angulo text, p_hallazgo_id uuid)
 returns boolean
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select exists (
    select 1
      from public.reportes_comparativos r
      join public.reportes_estado_inicial ri on ri.id = r.reporte_inicial_id and ri.estado = 'aceptado'
      join public.reporte_hallazgos h on h.reporte_id = ri.id and h.id = p_hallazgo_id and h.estado in ('confirmado', 'agregado_a_mano')
      join public.inspeccion_fotos f on f.id = h.foto_id and f.angulo = p_angulo
     where r.id = p_reporte_id);
$function$;

-- Recalcula la marca de un ángulo según sus diferencias vigentes: con alguna ⇒ «con_diferencias»; sin ninguna y estaba «con_diferencias» ⇒ «pendiente».
create or replace function public.hu19_recalcular_marca(p_angulo_id uuid, p_usuario uuid)
 returns text
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_marca text;
  v_hay   boolean;
begin
  select a.marca into v_marca from public.comparativo_angulos a where a.id = p_angulo_id;
  select exists (select 1 from public.comparativo_diferencias d where d.angulo_id = p_angulo_id and d.estado in ('confirmada', 'corregida', 'agregada_a_mano')) into v_hay;
  if v_hay and v_marca <> 'con_diferencias' then
    update public.comparativo_angulos a set marca = 'con_diferencias', marcado_por = p_usuario where a.id = p_angulo_id;
    return 'con_diferencias';
  elsif not v_hay and v_marca = 'con_diferencias' then
    update public.comparativo_angulos a set marca = 'pendiente' where a.id = p_angulo_id;
    return 'pendiente';
  end if;
  return v_marca;
end $function$;

--   p_accion: confirmar | corregir | descartar | reabrir
create or replace function public.hu19_auditar_diferencia(
  p_diferencia_id       uuid,
  p_usuario             uuid,
  p_accion              text,
  p_tipo_final          text,
  p_hallazgo_inicial_id uuid,
  p_comentario          text
) returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_d       public.comparativo_diferencias;
  v_rep     public.reportes_comparativos;
  v_ang     public.comparativo_angulos;
  v_estado  text;
  v_tipo    text;
  v_enlace  uuid;
  v_cat     text;
  v_coment  text;
  v_marca   text;
begin
  select * into v_d from public.comparativo_diferencias d where d.id = p_diferencia_id;
  if not found then
    raise exception 'Diferencia inexistente' using errcode = 'H1908';
  end if;
  select * into v_rep from public.reportes_comparativos r where r.id = v_d.reporte_id for update;
  -- Defensa en profundidad: solo el conductor ASIGNADO. Si no, mismo error que «no existe» (el backend lo traduce a 404).
  if not public.hu19_es_conductor_del(v_rep.servicio_id, p_usuario) then
    raise exception 'Diferencia inexistente' using errcode = 'H1908';
  end if;
  if v_rep.estado not in ('borrador_ia', 'borrador_manual') then
    raise exception 'El reporte no admite auditoría en estado %', v_rep.estado using errcode = 'H1903';
  end if;
  select * into v_ang from public.comparativo_angulos a where a.id = v_d.angulo_id;

  v_coment := case when p_comentario is null then v_d.comentario_conductor else nullif(btrim(p_comentario), '') end;
  v_enlace := p_hallazgo_inicial_id;

  case p_accion
    when 'confirmar' then
      if v_d.origen <> 'ia' then raise exception 'Solo se confirma una diferencia de la IA' using errcode = 'H1904'; end if;
      v_estado := 'confirmada'; v_tipo := v_d.tipo_ia;
    when 'corregir' then
      if p_tipo_final is null or p_tipo_final not in ('rayon', 'golpe', 'abolladura', 'pieza_faltante', 'alteracion_pintura') then
        raise exception 'Tipo no válido' using errcode = 'H1904';
      end if;
      v_tipo := p_tipo_final;
      v_estado := case when v_d.origen = 'conductor' then 'agregada_a_mano'
                       when v_tipo = v_d.tipo_ia then 'confirmada' else 'corregida' end;
    when 'descartar' then
      v_estado := 'descartada'; v_tipo := case when v_d.origen = 'conductor' then v_d.tipo_final end; v_enlace := null;
    when 'reabrir' then
      v_estado := case when v_d.origen = 'conductor' then 'agregada_a_mano' else 'propuesta' end;
      v_tipo := case when v_d.origen = 'conductor' then v_d.tipo_final end;
      v_enlace := case when v_d.origen = 'conductor' then v_d.hallazgo_inicial_id end;
      if v_d.origen = 'conductor' and v_tipo is null then raise exception 'La diferencia no tiene tipo' using errcode = 'H1904'; end if;
    else
      raise exception 'Acción no válida' using errcode = 'H1904';
  end case;

  -- El enlace solo existe en una diferencia vigente y debe ser enlazable (reporte aceptado de este servicio, del mismo ángulo).
  if v_estado not in ('confirmada', 'corregida', 'agregada_a_mano') then
    v_enlace := null;
  end if;
  if v_enlace is not null and not public.hu19_hallazgo_enlazable(v_rep.id, v_ang.angulo, v_enlace) then
    raise exception 'El hallazgo no se puede enlazar a esta diferencia' using errcode = 'H1909';
  end if;
  v_cat := case when v_estado in ('confirmada', 'corregida', 'agregada_a_mano')
                then case when v_enlace is not null then 'preexistente' when v_tipo = 'alteracion_pintura' then 'alteracion_pintura' else 'dano_nuevo' end end;

  update public.comparativo_diferencias d
     set estado = v_estado, tipo_final = v_tipo, hallazgo_inicial_id = v_enlace, categoria = v_cat,
         comentario_conductor = v_coment, corregido_por = p_usuario
   where d.id = p_diferencia_id;
  v_marca := public.hu19_recalcular_marca(v_d.angulo_id, p_usuario);
  return jsonb_build_object('estado', v_estado, 'categoria', v_cat, 'marca', v_marca);
end $function$;

-- Agrega a mano una diferencia en un ángulo comparable (también en modo manual).
create or replace function public.hu19_agregar_diferencia(
  p_reporte_id          uuid,
  p_angulo              text,
  p_usuario             uuid,
  p_tipo                text,
  p_hallazgo_inicial_id uuid,
  p_comentario          text
) returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rep public.reportes_comparativos;
  v_ang public.comparativo_angulos;
  v_id  uuid;
  v_cat text;
begin
  select * into v_rep from public.reportes_comparativos r where r.id = p_reporte_id for update;
  if not found or not public.hu19_es_conductor_del(v_rep.servicio_id, p_usuario) then
    raise exception 'Reporte inexistente' using errcode = 'H1908';
  end if;
  if v_rep.estado not in ('borrador_ia', 'borrador_manual') then
    raise exception 'El reporte no admite cambios en estado %', v_rep.estado using errcode = 'H1903';
  end if;
  select * into v_ang from public.comparativo_angulos a where a.reporte_id = p_reporte_id and a.angulo = p_angulo;
  if not found or v_ang.resultado <> 'comparable' then
    raise exception 'El ángulo no es comparable en este reporte' using errcode = 'H1909';
  end if;
  if p_tipo is null or p_tipo not in ('rayon', 'golpe', 'abolladura', 'pieza_faltante', 'alteracion_pintura') then
    raise exception 'Tipo no válido' using errcode = 'H1904';
  end if;
  if p_hallazgo_inicial_id is not null and not public.hu19_hallazgo_enlazable(p_reporte_id, p_angulo, p_hallazgo_inicial_id) then
    raise exception 'El hallazgo no se puede enlazar a esta diferencia' using errcode = 'H1909';
  end if;
  v_cat := case when p_hallazgo_inicial_id is not null then 'preexistente' when p_tipo = 'alteracion_pintura' then 'alteracion_pintura' else 'dano_nuevo' end;

  insert into public.comparativo_diferencias (reporte_id, angulo_id, origen, estado, tipo_final, hallazgo_inicial_id, categoria, comentario_conductor, autor_id)
  values (p_reporte_id, v_ang.id, 'conductor', 'agregada_a_mano', p_tipo, p_hallazgo_inicial_id, v_cat, nullif(btrim(coalesce(p_comentario, '')), ''), p_usuario)
  returning id into v_id;
  perform public.hu19_recalcular_marca(v_ang.id, p_usuario);
  return jsonb_build_object('id', v_id, 'categoria', v_cat);
end $function$;

--   p_marca: igual | pendiente. «con_diferencias» se deriva de las diferencias vigentes, no se marca a mano.
create or replace function public.hu19_marcar_angulo(p_reporte_id uuid, p_angulo text, p_usuario uuid, p_marca text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rep public.reportes_comparativos;
  v_ang public.comparativo_angulos;
begin
  select * into v_rep from public.reportes_comparativos r where r.id = p_reporte_id for update;
  if not found or not public.hu19_es_conductor_del(v_rep.servicio_id, p_usuario) then
    raise exception 'Reporte inexistente' using errcode = 'H1908';
  end if;
  if v_rep.estado not in ('borrador_ia', 'borrador_manual') then
    raise exception 'El reporte no admite cambios en estado %', v_rep.estado using errcode = 'H1903';
  end if;
  if p_marca is null or p_marca not in ('igual', 'pendiente') then
    raise exception 'Marca no válida' using errcode = 'H1904';
  end if;
  select * into v_ang from public.comparativo_angulos a where a.reporte_id = p_reporte_id and a.angulo = p_angulo;
  if not found or v_ang.resultado <> 'comparable' then
    raise exception 'El ángulo no es comparable en este reporte' using errcode = 'H1909';
  end if;
  if v_ang.marca = p_marca then
    return jsonb_build_object('marca', v_ang.marca, 'repetida', true);
  end if;
  if p_marca = 'igual' and exists (select 1 from public.comparativo_diferencias d where d.angulo_id = v_ang.id and d.estado in ('propuesta', 'confirmada', 'corregida', 'agregada_a_mano')) then
    raise exception 'El ángulo tiene diferencias sin descartar: no se puede marcar igual' using errcode = 'H1904';
  end if;
  if p_marca = 'pendiente' and v_ang.marca = 'con_diferencias' then
    raise exception 'La marca «con diferencias» se quita descartando sus diferencias' using errcode = 'H1904';
  end if;
  update public.comparativo_angulos a set marca = p_marca, marcado_por = case when p_marca = 'igual' then p_usuario end where a.id = v_ang.id;
  return jsonb_build_object('marca', p_marca, 'repetida', false);
end $function$;

-- El botón «Confirmar los N ángulos sin diferencias»: marca «igual» los comparables pendientes que no tienen ninguna diferencia propuesta ni vigente.
create or replace function public.hu19_marcar_angulos_sin_diferencias(p_reporte_id uuid, p_usuario uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rep public.reportes_comparativos;
  v_n   integer;
begin
  select * into v_rep from public.reportes_comparativos r where r.id = p_reporte_id for update;
  if not found or not public.hu19_es_conductor_del(v_rep.servicio_id, p_usuario) then
    raise exception 'Reporte inexistente' using errcode = 'H1908';
  end if;
  if v_rep.estado not in ('borrador_ia', 'borrador_manual') then
    raise exception 'El reporte no admite cambios en estado %', v_rep.estado using errcode = 'H1903';
  end if;
  update public.comparativo_angulos a set marca = 'igual', marcado_por = p_usuario
   where a.reporte_id = p_reporte_id and a.resultado = 'comparable' and a.marca = 'pendiente'
     and not exists (select 1 from public.comparativo_diferencias d where d.angulo_id = a.id and d.estado in ('propuesta', 'confirmada', 'corregida', 'agregada_a_mano'));
  get diagnostics v_n = row_count;
  return jsonb_build_object('marcados', v_n);
end $function$;

-- Confirma el reporte: calcula la cobertura y el porcentaje FINAL sobre lo auditado y pasa a `confirmado_conductor`. Idempotente.
-- Replica domain/porcentaje.ts: la misma tabla de casos se prueba en las dos (E-porcentaje).
create or replace function public.hu19_confirmar_reporte(p_reporte_id uuid, p_usuario uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_rep        public.reportes_comparativos;
  v_propuestas integer;
  v_sin_marca  text[];
  v_exigidos   integer;
  v_comparables integer;
  v_cambios    integer;
  v_pct        numeric(5, 2);
begin
  select * into v_rep from public.reportes_comparativos r where r.id = p_reporte_id for update;
  if not found or not public.hu19_es_conductor_del(v_rep.servicio_id, p_usuario) then
    raise exception 'Reporte inexistente' using errcode = 'H1908';
  end if;
  if v_rep.estado = 'confirmado_conductor' and v_rep.confirmado_por is not distinct from p_usuario then
    return jsonb_build_object('estado', v_rep.estado, 'repetida', true, 'porcentaje', v_rep.porcentaje_final);
  end if;
  if v_rep.estado not in ('borrador_ia', 'borrador_manual') then
    raise exception 'El reporte no se puede confirmar en estado %', v_rep.estado using errcode = 'H1903';
  end if;

  select count(*) into v_propuestas from public.comparativo_diferencias d where d.reporte_id = p_reporte_id and d.estado = 'propuesta';
  select coalesce(array_agg(a.angulo order by a.angulo), '{}'::text[]) into v_sin_marca
    from public.comparativo_angulos a where a.reporte_id = p_reporte_id and a.resultado = 'comparable' and a.marca = 'pendiente';
  if v_propuestas > 0 or cardinality(v_sin_marca) > 0 then
    raise exception 'Quedan diferencias sin revisar o ángulos sin marca' using errcode = 'H1905',
      hint = jsonb_build_object('propuestas', v_propuestas, 'angulos_sin_marca', to_jsonb(v_sin_marca))::text;
  end if;

  select count(*) filter (where a.resultado in ('comparable', 'no_comparable')),
         count(*) filter (where a.resultado = 'comparable'),
         count(*) filter (where a.resultado = 'comparable' and exists (
           select 1 from public.comparativo_diferencias d
            where d.angulo_id = a.id and d.estado in ('confirmada', 'corregida', 'agregada_a_mano') and d.categoria in ('dano_nuevo', 'alteracion_pintura')))
    into v_exigidos, v_comparables, v_cambios
    from public.comparativo_angulos a where a.reporte_id = p_reporte_id;
  v_pct := case when v_comparables = 0 then null else round(100.0 * (v_comparables - v_cambios) / v_comparables, 1) end;

  update public.reportes_comparativos r
     set estado = 'confirmado_conductor', confirmado_por = p_usuario, angulos_exigidos = v_exigidos, angulos_comparables = v_comparables,
         angulos_con_cambios = v_cambios, porcentaje_final = v_pct
   where r.id = p_reporte_id;
  return jsonb_build_object('estado', 'confirmado_conductor', 'repetida', false, 'porcentaje', v_pct,
                            'exigidos', v_exigidos, 'comparables', v_comparables, 'con_cambios', v_cambios);
end $function$;

-- 4. Lecturas para el backend ---------------------------------------------------------------------------
-- Hallazgos del reporte inicial aceptado en los ángulos comparables (para la lista y las sugerencias del conductor). Incluye `no_coincide` (RH19-26).
create or replace function public.hu19_sugerir_preexistentes(p_reporte_id uuid)
 returns table (angulo text, hallazgo_id uuid, tipo text, no_coincide boolean)
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select a.angulo::text, h.id, h.tipo, h.no_coincide
    from public.reportes_comparativos r
    join public.reportes_estado_inicial ri on ri.id = r.reporte_inicial_id and ri.estado = 'aceptado'
    join public.reporte_hallazgos h on h.reporte_id = ri.id and h.estado in ('confirmado', 'agregado_a_mano')
    join public.inspeccion_fotos f on f.id = h.foto_id
    join public.comparativo_angulos a on a.reporte_id = r.id and a.angulo = f.angulo and a.resultado = 'comparable'
   where r.id = p_reporte_id
   order by a.angulo, h.created_at;
$function$;

-- Las rutas de las dos fotos de cada ángulo comparable (el backend las lee del bucket privado).
create or replace function public.hu19_pares_reporte(p_reporte_id uuid)
 returns table (angulo text, foto_inicial_id uuid, foto_final_id uuid, ruta_inicial text, ruta_final text)
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select a.angulo::text, a.foto_inicial_id, a.foto_final_id, fi.foto_url, ff.foto_url
    from public.comparativo_angulos a
    join public.inspeccion_fotos fi on fi.id = a.foto_inicial_id
    join public.inspeccion_fotos ff on ff.id = a.foto_final_id
   where a.reporte_id = p_reporte_id and a.resultado = 'comparable'
   order by a.angulo;
$function$;

-- Servicios en en_camino_regreso con la final cerrada y sin reporte (el barrido los crea). Devuelve también el cliente: el backend decide la IA por cuenta.
create or replace function public.hu19_pendientes_de_creacion(p_limite integer)
 returns table (servicio_id uuid, cliente_id uuid)
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select s.id, s.cliente_id
    from public.servicios s
   where s.estado::text = 'en_camino_regreso'
     and exists (select 1 from public.inspecciones i where i.servicio_id = s.id and i.tipo::text = 'final' and i.estado = 'cerrada')
     and not exists (select 1 from public.reportes_comparativos r where r.servicio_id = s.id)
   order by s.id
   limit greatest(coalesce(p_limite, 20), 1);
$function$;

-- 5. Permisos: solo el backend. Supabase concede EXECUTE por defecto a anon y authenticated en las funciones nuevas.
do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname like 'hu19\_%'
              and p.proname not like 'hu19\_%\_antes\_%' and p.proname not in ('hu19_bloquear_truncate') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';

commit;
