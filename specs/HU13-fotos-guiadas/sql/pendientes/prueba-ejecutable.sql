-- ============================================================
-- HU13 · PRUEBA EJECUTABLE — BEGIN … ROLLBACK, sin datos personales y sin dejar ningún cambio   (NO EJECUTADA — la ejecuta Sofía)
--
-- Cuándo: después de la migración B (candados, cascadas, funciones) y otra vez después de la C (permisos). Antes de la C los
-- casos P01–P09 salen «PERMITIDO»: es el contraste del hueco que la migración C cierra.
-- Qué usa: UN servicio, su conductor y otro conductor, su cliente que YA existen. Solo lee sus ids dentro de la función y NO los
-- devuelve. Todo lo que crea (inspección, fotos) y el DELETE del servicio de la prueba de cascada corren dentro de UNA
-- transacción que termina en un error centinela (ES998): nada llega a quedar guardado. Y el script entero termina en ROLLBACK.
-- Si falta un servicio, un segundo conductor o un cliente, dice «omitida» en vez de inventar datos.
-- Si tu editor solo muestra el resultado de la última sentencia, ejecuta desde BEGIN hasta el SELECT final SIN el ROLLBACK y luego
-- ejecuta ROLLBACK.
--
-- Casos:
--   T01–T14  candados (migración B): registrar toma, idempotencia, hora del servidor, inmutabilidad, borrado directo, reemplazo,
--            cierre con obligatorios pendientes y completo, inspección cerrada, columnas de IA todavía editables, TRUNCATE y
--            CASCADA (borrar un servicio con fotos confirmadas y una inspección cerrada DEBE funcionar).
--   P01–P09  permisos (migración C): un token de cliente y uno de OTRO conductor no leen ni escriben; el conductor asignado
--            lee pero no escribe; anon no lee; ni la app puede llamar a las funciones del backend.
-- Esperado después de B: ok_candados = true. Esperado después de C: ok_permisos = true.
-- ============================================================
begin;

create function pg_temp.intentar(p_sql text, p_sub uuid, p_rol text) returns text
language plpgsql as $f$
declare
  n       bigint := 0;
  v_state text;
  v_msg   text;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', p_rol)::text, true);
    execute format('set local role %I', p_rol);
    execute p_sql;
    get diagnostics n = row_count;
    raise exception 'revertir' using errcode = 'ES999';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
    if v_state = 'ES999' then
      return case when n = 0 then 'sin filas' else 'PERMITIDO' end;
    end if;
    return 'bloqueado [' || v_state || ']: ' || left(v_msg, 80);
  end;
end $f$;

create function pg_temp.visibles(p_sql text, p_sub uuid, p_rol text) returns bigint
language plpgsql as $f$
declare
  n bigint;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', p_rol)::text, true);
    execute format('set local role %I', p_rol);
    execute p_sql into n;
    raise exception 'revertir' using errcode = 'ES999';
  exception when others then
    return coalesce(n, -1);
  end;
end $f$;

create function pg_temp.probar() returns jsonb
language plpgsql as $f$
declare
  r          jsonb := '{}'::jsonb;
  v_serv     uuid;
  v_cond     uuid;
  v_cond_u   uuid;
  v_otro_u   uuid;
  v_cli_u    uuid;
  v_insp     uuid;
  v_k1       uuid := gen_random_uuid();
  v_k2       uuid := gen_random_uuid();
  v_k3       uuid := gen_random_uuid();
  x          jsonb;
  v_foto     uuid;
  v_state    text;
  v_det      text;
  v_n        bigint;
  v_ts       timestamptz;
begin
  begin
    select s.id, s.conductor_id into v_serv, v_cond from servicios s order by (s.conductor_id is not null) desc, s.id limit 1;
    if v_serv is null then raise exception 'omitida: no hay servicios' using errcode = 'ES997'; end if;
    if v_cond is null then select c.id into v_cond from conductores c order by c.id limit 1; end if;
    select c.user_id into v_cond_u from conductores c where c.id = v_cond;
    select c.user_id into v_otro_u from conductores c where c.id <> v_cond order by c.id limit 1;
    select cl.user_id into v_cli_u from servicios s join clientes cl on cl.id = s.cliente_id where s.id = v_serv;
    if v_cond_u is null or v_otro_u is null or v_cli_u is null then
      raise exception 'omitida: falta conductor, segundo conductor o cliente' using errcode = 'ES997';
    end if;
    update servicios set conductor_id = v_cond where id = v_serv;          -- se revierte con el centinela
    if exists (select 1 from inspecciones where servicio_id = v_serv and tipo = 'inicial') then
      raise exception 'omitida: el servicio elegido ya tiene inspección inicial' using errcode = 'ES997';
    end if;

    -- ---- Candados (migración B) ----------------------------------------------------
    insert into inspecciones (servicio_id, tipo) values (v_serv, 'inicial') returning id into v_insp;

    x := public.hu13_registrar_toma(v_insp, 'frontal', v_k1, v_insp::text || '/a.jpg', '{"nitidez":100}'::jsonb, true, '[]'::jsonb, 8);
    r := r || jsonb_build_object('T01_registrar', (x ->> 'repetida') = 'false' and (x -> 'foto' ->> 'intento') = '1');
    x := public.hu13_registrar_toma(v_insp, 'frontal', v_k1, v_insp::text || '/a.jpg', '{"nitidez":100}'::jsonb, true, '[]'::jsonb, 8);
    select count(*) into v_n from inspeccion_fotos where inspeccion_id = v_insp;
    r := r || jsonb_build_object('T02_idempotente', (x ->> 'repetida') = 'true' and v_n = 1);

    select f.id into v_foto from inspeccion_fotos f where f.inspeccion_id = v_insp and f.clave_toma = v_k1;
    update inspeccion_fotos set estado = 'confirmada', confirmada_por = v_cond_u, confirmada_at = '2000-01-01' where id = v_foto
    returning confirmada_at into v_ts;
    r := r || jsonb_build_object('T03_hora_del_servidor', v_ts > now() - interval '1 minute');

    r := r || jsonb_build_object('T04_foto_url_inmutable',
           pg_temp.intentar(format('update inspeccion_fotos set foto_url = %L where id = %L', 'otra', v_foto), null, 'postgres') like 'bloqueado%');
    r := r || jsonb_build_object('T05_confirmada_no_retrocede',
           pg_temp.intentar(format('update inspeccion_fotos set estado = %L where id = %L', 'subida', v_foto), null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar(format('update inspeccion_fotos set estado = %L where id = %L', 'descartada', v_foto), null, 'postgres') like 'bloqueado%');
    r := r || jsonb_build_object('T06_delete_directo_falla',
           pg_temp.intentar(format('delete from inspeccion_fotos where id = %L', v_foto), null, 'postgres') like 'bloqueado%');

    x := public.hu13_registrar_toma(v_insp, 'frontal', v_k2, v_insp::text || '/b.jpg', '{"nitidez":90}'::jsonb, false, '["borrosa"]'::jsonb, 8);
    select count(*) into v_n from inspeccion_fotos where inspeccion_id = v_insp and angulo = 'frontal' and estado in ('subida', 'confirmada');
    r := r || jsonb_build_object('T07_reemplazo',
           (x -> 'foto' ->> 'intento') = '2' and v_n = 1
           and (select estado from inspeccion_fotos where id = v_foto) = 'reemplazada');

    -- T07b: la misma clave con OTRO ángulo no se acepta (H1303); T07c: tope de intentos (H1302) con p_max_intentos = 2
    begin
      perform public.hu13_registrar_toma(v_insp, 'trasera', v_k2, 'x', '{}'::jsonb, true, '[]'::jsonb, 8);
      r := r || jsonb_build_object('T07b_clave_con_otro_angulo', false);
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
      r := r || jsonb_build_object('T07b_clave_con_otro_angulo', v_state = 'H1303');
    end;
    begin
      perform public.hu13_registrar_toma(v_insp, 'frontal', gen_random_uuid(), 'x', '{}'::jsonb, true, '[]'::jsonb, 2);
      r := r || jsonb_build_object('T07c_tope_de_intentos', false);
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
      r := r || jsonb_build_object('T07c_tope_de_intentos', v_state = 'H1302');
    end;

    r := r || jsonb_build_object('T08_no_se_inserta_confirmada',
           pg_temp.intentar(format('insert into inspeccion_fotos (inspeccion_id, angulo, foto_url, estado, confirmada_por, confirmada_at) values (%L, %L, %L, %L, %L, now())',
                                   v_insp, 'trasera', 'x', 'confirmada', v_cond_u), null, 'postgres') like 'bloqueado%');

    x := public.hu13_cerrar_inspeccion(v_insp, v_cond_u, array['frontal', 'trasera'], 1);
    r := r || jsonb_build_object('T09_cierre_con_pendientes', (x ->> 'cerrada') = 'false' and x -> 'faltan' = '["frontal","trasera"]'::jsonb);

    update inspeccion_fotos set estado = 'confirmada', confirmada_por = v_cond_u, con_advertencias = true
     where inspeccion_id = v_insp and angulo = 'frontal' and estado = 'subida';
    perform public.hu13_registrar_toma(v_insp, 'trasera', v_k3, v_insp::text || '/c.jpg', '{}'::jsonb, true, '[]'::jsonb, 8);
    update inspeccion_fotos set estado = 'confirmada', confirmada_por = v_cond_u where inspeccion_id = v_insp and angulo = 'trasera' and estado = 'subida';

    -- Permisos ANTES de cerrar (hay fotos que ver). Después de la migración C todos deben salir «bloqueado» o 0 filas visibles.
    r := r || jsonb_build_object(
      'P01_cliente_lee_fotos',   pg_temp.visibles('select count(*) from inspeccion_fotos', v_cli_u, 'authenticated'),
      'P02_otro_conductor_lee',  pg_temp.visibles('select count(*) from inspeccion_fotos', v_otro_u, 'authenticated'),
      'P03_asignado_lee',        pg_temp.visibles('select count(*) from inspeccion_fotos', v_cond_u, 'authenticated'),
      'P04_cliente_lee_cabecera',pg_temp.visibles('select count(*) from inspecciones', v_cli_u, 'authenticated'),
      'P05_otro_conductor_cabecera', pg_temp.visibles('select count(*) from inspecciones', v_otro_u, 'authenticated'),
      'P06_asignado_cabecera',   pg_temp.visibles('select count(*) from inspecciones', v_cond_u, 'authenticated'),
      'P07_anon_lee',            pg_temp.intentar('select count(*) from inspeccion_fotos', null, 'anon'),
      'P08_asignado_escribe',    pg_temp.intentar(format('update inspeccion_fotos set estado = %L where inspeccion_id = %L', 'descartada', v_insp), v_cond_u, 'authenticated')
                                 || ' | ' || pg_temp.intentar(format('insert into inspeccion_fotos (inspeccion_id, angulo, foto_url) values (%L, %L, %L)', v_insp, 'capo', 'x'), v_cond_u, 'authenticated')
                                 || ' | ' || pg_temp.intentar(format('update inspecciones set estado = %L where id = %L', 'cerrada', v_insp), v_cond_u, 'authenticated'),
      'P08b_cliente_escribe',    pg_temp.intentar(format('update inspecciones set observaciones_conductor = %L where id = %L', 'x', v_insp), v_cli_u, 'authenticated'),
      'P09_app_llama_funciones', pg_temp.intentar(format('select public.hu13_cerrar_inspeccion(%L, %L, array[%L], 1)', v_insp, v_cond_u, 'frontal'), v_cond_u, 'authenticated'));

    x := public.hu13_cerrar_inspeccion(v_insp, v_cond_u, array['frontal', 'trasera'], 1);
    r := r || jsonb_build_object('T10_cierre_completo',
           (x ->> 'cerrada') = 'true'
           and exists (select 1 from inspecciones i where i.id = v_insp and i.estado = 'cerrada' and i.cerrada_por = v_cond_u
                        and i.cerrada_at > now() - interval '1 minute' and i.version_plantilla = 1));
    x := public.hu13_cerrar_inspeccion(v_insp, v_cond_u, array['frontal', 'trasera'], 1);
    r := r || jsonb_build_object('T10b_cierre_idempotente', (x ->> 'repetida') = 'true');

    begin
      perform public.hu13_registrar_toma(v_insp, 'capo', gen_random_uuid(), 'x', '{}'::jsonb, true, '[]'::jsonb, 8);
      r := r || jsonb_build_object('T11_cerrada_no_admite_fotos', false);
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
      r := r || jsonb_build_object('T11_cerrada_no_admite_fotos', v_state = 'H1301');
    end;
    r := r || jsonb_build_object('T11b_cerrada_no_se_reabre',
           pg_temp.intentar(format('update inspecciones set estado = %L, cerrada_por = null, cerrada_at = null where id = %L', 'en_curso', v_insp), null, 'postgres') like 'bloqueado%');
    r := r || jsonb_build_object('T11c_columnas_de_ia_y_hu33_siguen_editables',
           pg_temp.intentar(format('update inspecciones set observaciones_conductor = %L where id = %L', 'nota', v_insp), null, 'postgres') = 'PERMITIDO'
       and pg_temp.intentar(format('update inspecciones set correcciones_cliente = null, observaciones_conductor = null where id = %L', v_insp), null, 'postgres') = 'PERMITIDO');
    r := r || jsonb_build_object('T12_delete_inspeccion_directo_falla',
           pg_temp.intentar(format('delete from inspecciones where id = %L', v_insp), null, 'postgres') like 'bloqueado%');
    r := r || jsonb_build_object('T13_truncate_falla',
           pg_temp.intentar('truncate inspeccion_fotos', null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar('truncate inspecciones', null, 'postgres') like 'bloqueado%');

    -- CASCADA: borrar el servicio con fotos confirmadas y una inspección cerrada debe funcionar (RF-28).
    begin
      delete from servicios where id = v_serv;
      r := r || jsonb_build_object('T14_cascada_desde_servicio',
             not exists (select 1 from inspecciones where id = v_insp) and not exists (select 1 from inspeccion_fotos where inspeccion_id = v_insp));
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_det = message_text;
      r := r || jsonb_build_object('T14_cascada_desde_servicio',
        case when v_det like 'Las fotos de una inspección no se borran%' or v_det like 'Una inspección no se borra%'
             then 'FALLO [' || v_state || ']: ' || left(v_det, 80)
             else 'omitida: lo impide algo ajeno a la HU13 [' || v_state || ']' end);
    end;

    raise exception 'resultado' using errcode = 'ES998', detail = r::text;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail;
    if v_state = 'ES998' then return v_det::jsonb; end if;
    if v_state = 'ES997' then return jsonb_build_object('omitida', sqlerrm); end if;
    return jsonb_build_object('error_inesperado', v_state || ': ' || left(sqlerrm, 160), 'parcial', r);
  end;
end $f$;

create temp table t_resultado on commit drop as select pg_temp.probar() as j;

select jsonb_build_object(
  'resultado', j,
  'ok_candados',
    (j ? 'T01_registrar') and (select bool_and(v::text = 'true' or v::text like '"omitida:%')
       from jsonb_each(j) e(k, v) where k like 'T%'),
  'ok_permisos',
    (j ->> 'P01_cliente_lee_fotos')::bigint in (0, -1) and (j ->> 'P02_otro_conductor_lee')::bigint in (0, -1)
    and (j ->> 'P04_cliente_lee_cabecera')::bigint in (0, -1) and (j ->> 'P05_otro_conductor_cabecera')::bigint in (0, -1)
    and (j ->> 'P03_asignado_lee')::bigint > 0 and (j ->> 'P06_asignado_cabecera')::bigint > 0
    and (j ->> 'P07_anon_lee') like 'bloqueado%'
    and (j ->> 'P08_asignado_escribe') not like '%PERMITIDO%' and (j ->> 'P08b_cliente_escribe') not like 'PERMITIDO%'
    and (j ->> 'P09_app_llama_funciones') like 'bloqueado%'
) as hu13_prueba_ejecutable from t_resultado;

rollback;
