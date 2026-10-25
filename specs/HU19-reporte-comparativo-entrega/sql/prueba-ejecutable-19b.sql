-- ============================================================
-- HU19 · PRUEBA EJECUTABLE (bloque 19-B) — BEGIN … ROLLBACK, sin datos personales y sin dejar ningún cambio   (NO EJECUTADA — la ejecuta Sofía)
--
-- Cuándo: después de las migraciones A, B, B2 y D de HU19 (la C ya está). La migración E (ES426) puede estar o no: sin ella, las claves de ES426 (F21, F21b y
-- F22) salen «omitidas» (no cuentan como aprobadas) y se repite esta prueba DESPUÉS de ejecutar la E (T62).
-- Qué usa: UN servicio SIN ninguna inspección y, si existe, un SEGUNDO servicio sin inspección (para el camino del desacuerdo), sus conductores y clientes, y un
-- administrador, que YA existen. Solo lee sus ids dentro de la función y NO los devuelve. Todo lo que crea (inspecciones, fotos, excepciones, reporte inicial aceptado,
-- reportes comparativos, notificaciones y cambios de estado del servicio) corre dentro de UNA transacción que termina en un error centinela (ES998): nada llega a quedar
-- guardado. Y el script entero termina en ROLLBACK. Si falta un servicio, un segundo conductor, un cliente o un administrador, dice «omitida» en vez de inventar datos.
-- Si tu editor solo muestra el resultado de la última sentencia, ejecuta desde BEGIN hasta el SELECT final SIN el ROLLBACK y luego ejecuta ROLLBACK.
--
-- Casos (la lista exacta está al final, en `claves`):
--   F01–F05  responder: el reporte en borrador es inexistente para el cliente; usuario ajeno o sin sesión ⇒ H1908; decisión no válida ⇒ H1904; desacuerdo sin
--            comentario ⇒ H1906|comentario; marca de una diferencia ajena ⇒ H1909 sin cambiar nada
--   F06–F09  validar con observaciones y una marca; una sola respuesta (idempotente / otra decisión ⇒ H1910); el reporte validado es definitivo (H1902/H1904) salvo
--            poner en NULL los textos libres (anonimización)
--   F10      desacuerdo ⇒ con_desacuerdo y escalado_at; idempotente; otra decisión ⇒ H1910
--   F11–F15  resolver: solo un administrador (H1910), motivo de 10 a 500 (H1906|motivo), idempotente, solo un desacuerdo (H1903), inexistente (H1908); el resuelto es definitivo
--   F16–F20  señal de cobro (contrato con HU21): sin reporte, borrador, confirmado, validado sin entrega, validado + entrega del conductor (habilita), bypass del administrador
--            sin reporte validado (entregado_por_bypass = true y cobro_habilitado = false), resuelto + entrega y bypass (cobro habilitado)
--   F21–F23  ES426: el conductor sin reporte validado o resuelto no entrega; con validado o resuelto, sí; el administrador con motivo, siempre
--   F24      la matriz transiciones_estado conserva sus 86 filas y el hash que verificó HU18
--   F25      métricas del administrador
--   F26–F27  notificaciones (cuatro tipos nuevos) y permisos de las funciones de la D
--   F28      CASCADA: borrar los servicios con un reporte validado y uno resuelto borra todo SIN error
-- Esperado: ok = true y claves_faltantes = [] y claves_con_fallo = [].
-- ============================================================
begin;

-- Código SQLSTATE con el que falla una sentencia (o 'OK' si no falla). Todo se revierte.
create function pg_temp.codigo(p_sql text) returns text
language plpgsql as $f$
declare
  v_state text;
begin
  begin
    execute p_sql;
    raise exception 'revertir' using errcode = 'ES999';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    return case when v_state = 'ES999' then 'OK' else v_state end;
  end;
end $f$;

-- SQLSTATE y hint (separados por «|») con los que falla una sentencia, o 'OK'. Todo se revierte.
create function pg_temp.codigo_y_hint(p_sql text) returns text
language plpgsql as $f$
declare
  v_state text;
  v_hint  text;
begin
  begin
    execute p_sql;
    raise exception 'revertir' using errcode = 'ES999';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_hint = pg_exception_hint;
    return case when v_state = 'ES999' then 'OK' else v_state || '|' || coalesce(v_hint, '') end;
  end;
end $f$;

-- La plantilla v1 vive en el backend; aquí se repiten los ids SOLO para la prueba.
create function pg_temp.obligatorios() returns text[] language sql as $f$
  select array['frontal', 'trasera', 'lateral_izquierdo', 'lateral_derecho', 'capo', 'rueda_delantera_izquierda',
               'rueda_delantera_derecha', 'rueda_trasera_izquierda', 'rueda_trasera_derecha', 'tablero']
$f$;
create function pg_temp.opcionales() returns text[] language sql as $f$
  select array['asientos', 'baul', 'habitaculo']
$f$;

-- Sube una toma de un ángulo (y la confirma si se pide). Devuelve el id de la foto.
create function pg_temp.tomar(p_insp uuid, p_ang text, p_user uuid, p_confirmar boolean default true) returns uuid
language plpgsql as $f$
declare
  v_id uuid;
begin
  perform public.hu13_registrar_toma(p_insp, p_ang, gen_random_uuid(), p_insp::text || '/' || gen_random_uuid()::text || '.jpg',
                                     '{}'::jsonb, true, '[]'::jsonb, 8);
  select f.id into v_id from public.inspeccion_fotos f where f.inspeccion_id = p_insp and f.angulo = p_ang and f.estado = 'subida';
  if p_confirmar then
    update public.inspeccion_fotos set estado = 'confirmada', confirmada_por = p_user where id = v_id;
  end if;
  return v_id;
end $f$;

-- Arma un servicio listo para el reporte comparativo:
--   · inspección INICIAL cerrada con las 10 obligatorias y «asientos» (sin «baul» ni «habitaculo»);
--   · reporte inicial de HU15 ACEPTADO por el cliente, con un hallazgo (rayón) en la foto inicial «frontal»;
--   · inspección FINAL cerrada: 8 obligatorias + «asientos» con foto, y excepciones activas en «tablero» y «rueda_trasera_derecha»;
--   · servicio en en_camino_regreso (UPDATE de la sesión: no pasa por el motor ni por el candado de HU09, que solo frena a la app).
create function pg_temp.armar(p_serv uuid, p_cond uuid, p_cond_u uuid, p_cli_u uuid) returns jsonb
language plpgsql as $f$
declare
  v_ini  uuid;
  v_fin  uuid;
  v_ang  text;
  v_rep  uuid;
  v_foto uuid;
  v_hall uuid;
  x      jsonb;
begin
  update public.servicios set conductor_id = p_cond where id = p_serv;

  insert into public.inspecciones (servicio_id, tipo) values (p_serv, 'inicial') returning id into v_ini;
  foreach v_ang in array (pg_temp.obligatorios() || array['asientos']) loop
    v_foto := pg_temp.tomar(v_ini, v_ang, p_cond_u, true);
  end loop;
  perform public.hu13_cerrar_inspeccion(v_ini, p_cond_u, pg_temp.obligatorios(), 1);

  x := public.hu15_crear_reporte(v_ini, false);
  v_rep := (x ->> 'id')::uuid;
  select f.id into v_foto from public.inspeccion_fotos f where f.inspeccion_id = v_ini and f.angulo = 'frontal' and f.estado = 'confirmada';
  insert into public.reporte_hallazgos (reporte_id, foto_id, tipo, origen, estado, autor_id)
  values (v_rep, v_foto, 'rayon', 'conductor', 'agregado_a_mano', p_cond_u) returning id into v_hall;
  perform public.hu15_enviar_reporte(v_rep, p_cond_u);
  perform public.hu15_responder_reporte(v_rep, p_cli_u, true, null, '[]'::jsonb, '[]'::jsonb, 3);

  insert into public.inspecciones (servicio_id, tipo) values (p_serv, 'final') returning id into v_fin;
  foreach v_ang in array array['frontal', 'trasera', 'lateral_izquierdo', 'lateral_derecho', 'capo', 'rueda_delantera_izquierda',
                               'rueda_delantera_derecha', 'rueda_trasera_izquierda', 'asientos'] loop
    v_foto := pg_temp.tomar(v_fin, v_ang, p_cond_u, true);
  end loop;
  perform public.hu18_registrar_excepcion(v_fin, 'tablero', 'acceso_bloqueado', p_cond_u, pg_temp.obligatorios(), pg_temp.opcionales(), 3);
  perform public.hu18_registrar_excepcion(v_fin, 'rueda_trasera_derecha', 'iluminacion_insuficiente', p_cond_u, pg_temp.obligatorios(), pg_temp.opcionales(), 3);
  perform public.hu18_cerrar_inspeccion_final(v_fin, p_cond_u, pg_temp.obligatorios(), pg_temp.opcionales(), 1, 3);

  update public.servicios set estado = 'en_camino_regreso' where id = p_serv;
  return jsonb_build_object('ini', v_ini, 'fin', v_fin, 'rep_ini', v_rep, 'hallazgo', v_hall);
end $f$;

create function pg_temp.probar() returns jsonb
language plpgsql as $f$
declare
  r          jsonb := '{}'::jsonb;
  v_serv     uuid;
  v_serv2    uuid;
  v_cond     uuid;
  v_cond_u   uuid;
  v_otro_u   uuid;
  v_cli      uuid;
  v_cli_u    uuid;
  v_cli2_u   uuid;
  v_adm      uuid;
  v_todos    text[];
  v_es426    boolean;
  a          jsonb;
  a2         jsonb;
  x          jsonb;
  y          jsonb;
  v_rep      uuid;
  v_rep2     uuid;
  d1         uuid;
  d2         uuid;
  v_t0       timestamptz;
  v_state    text;
  v_det      text;
  v_msg      text;
  v_ctx      text;
  v_clave    text := 'preparación';
begin
  begin
    v_todos := pg_temp.obligatorios() || pg_temp.opcionales();

    select s.id, s.conductor_id into v_serv, v_cond
      from servicios s
     where not exists (select 1 from inspecciones i where i.servicio_id = s.id)
     order by (s.conductor_id is not null) desc, s.id limit 1;
    if v_serv is null then raise exception 'omitida: no hay un servicio sin inspecciones' using errcode = 'ES997'; end if;
    select s.id into v_serv2 from servicios s
     where s.id <> v_serv and not exists (select 1 from inspecciones i where i.servicio_id = s.id) order by s.id limit 1;
    if v_cond is null then select c.id into v_cond from conductores c order by c.id limit 1; end if;
    select c.user_id into v_cond_u from conductores c where c.id = v_cond;
    select c.user_id into v_otro_u from conductores c where c.id <> v_cond order by c.id limit 1;
    select cl.user_id into v_cli_u from servicios s join clientes cl on cl.id = s.cliente_id where s.id = v_serv;
    select cl.user_id into v_cli2_u from servicios s join clientes cl on cl.id = s.cliente_id where s.id = v_serv2;
    select a.user_id into v_adm from administradores a order by a.user_id limit 1;
    if v_cond_u is null or v_otro_u is null or v_cli_u is null then
      raise exception 'omitida: falta conductor, segundo conductor o cliente' using errcode = 'ES997';
    end if;
    -- ¿Ya está la migración E (ES426)? Si no, esas claves salen «omitidas» (no cuentan como aprobadas).
    v_es426 := exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio' and p.prosrc like '%ES426%');

    -- ================= SERVICIO 1 · el cliente VALIDA =================
    v_clave := 'armar el servicio 1';
    a := pg_temp.armar(v_serv, v_cond, v_cond_u, v_cli_u);
    x := public.hu19_crear_reporte(v_serv, v_todos, false);   -- IA apagada: nace borrador_manual
    v_rep := (x ->> 'id')::uuid;

    -- ---- F01 · el cliente no ve un borrador: para él no existe todavía --------------------------------------------------------
    v_clave := 'F01';
    r := r || jsonb_build_object('F01_responder_antes_de_confirmar_es_inexistente',
           pg_temp.codigo(format('select public.hu19_responder_reporte(%L, %L, %L, null, null)', v_rep, v_cli_u, 'validar')) = 'H1908');

    -- ---- F16–F18 · señal de cobro SIN reporte validado ---------------------------------------------------------------------
    v_clave := 'F16–F18';
    r := r || jsonb_build_object('F16_senal_servicio_sin_reporte',
           (select count(*) = 1 and bool_and(s.reporte_estado = 'sin_reporte') and bool_and(s.cobro_habilitado = false)
                   and bool_and(s.vehiculo_entregado_at is null) and bool_and(s.entregado_por_bypass is null)
              from public.hu19_senal_cobro(gen_random_uuid()) s));
    r := r || jsonb_build_object('F17_senal_con_borrador_no_habilita',
           (select s.reporte_estado = 'borrador_manual' and s.cobro_habilitado = false and s.reporte_resuelto_at is null
              from public.hu19_senal_cobro(v_serv) s));

    -- ---- F21 · ES426: el conductor sin reporte validado no entrega (necesita la migración E) -------------------------------------
    v_clave := 'F21';
    if v_es426 then
      r := r || jsonb_build_object('F21_es426_conductor_sin_reporte_validado',
             pg_temp.codigo_y_hint(format('select public.cambiar_estado_servicio(%L, %L, %L, %L, %L, null, null)',
                                          v_serv, 'en_camino_regreso', 'vehiculo_entregado', v_cond_u, 'conductor')) = 'ES426|reporte_comparativo_no_validado');
    else
      r := r || jsonb_build_object('F21_es426_conductor_sin_reporte_validado', 'omitida: la migración E (ES426) no está ejecutada');
    end if;

    -- ---- F18 · bypass del administrador SIN reporte validado: entrega, queda marcada y NO habilita el cobro ---------------------------
    v_clave := 'F18';
    if v_adm is null then
      r := r || jsonb_build_object('F18_bypass_sin_reporte_validado', 'omitida: no hay ningún administrador en la base');
    else
      perform public.cambiar_estado_servicio(v_serv, 'en_camino_regreso', 'vehiculo_entregado', v_adm, 'admin', 'Entrega con bypass de prueba (HU19)', null);
      r := r || jsonb_build_object('F18_bypass_sin_reporte_validado',
             (select s.entregado_por_bypass is true and s.entregado_por_rol = 'admin' and s.cobro_habilitado = false
                     and s.reporte_estado = 'borrador_manual' and s.vehiculo_entregado_at is not null
                from public.hu19_senal_cobro(v_serv) s));
    end if;
    update servicios set estado = 'en_camino_regreso' where id = v_serv;   -- se vuelve atrás (solo para esta prueba)

    -- ---- Auditoría y confirmación del conductor (lo mínimo para que haya algo que validar) -------------------------------------------
    v_clave := 'confirmar servicio 1';
    x := public.hu19_agregar_diferencia(v_rep, 'capo', v_cond_u, 'golpe', null, 'COMENTARIO-CONDUCTOR');
    d1 := (x ->> 'id')::uuid;
    perform public.hu19_marcar_angulos_sin_diferencias(v_rep, v_cond_u);
    y := public.hu19_confirmar_reporte(v_rep, v_cond_u);
    r := r || jsonb_build_object('F17b_senal_confirmado_no_habilita',
           (y ->> 'estado') = 'confirmado_conductor'
           and (select s.reporte_estado = 'confirmado_conductor' and s.cobro_habilitado = false from public.hu19_senal_cobro(v_serv) s));

    -- ---- F02–F05 · lo que NO se permite al responder ----------------------------------------------------------------------------------
    v_clave := 'F02–F05';
    r := r || jsonb_build_object('F02_responder_usuario_ajeno_es_inexistente',
           pg_temp.codigo(format('select public.hu19_responder_reporte(%L, %L, %L, null, null)', v_rep, v_otro_u, 'validar')) = 'H1908'
           and pg_temp.codigo(format('select public.hu19_responder_reporte(%L, %L, %L, null, null)', v_rep, v_cond_u, 'validar')) = 'H1908'
           and pg_temp.codigo(format('select public.hu19_responder_reporte(%L, null, %L, null, null)', v_rep, 'validar')) = 'H1908'
           and pg_temp.codigo(format('select public.hu19_responder_reporte(%L, %L, %L, null, null)', gen_random_uuid(), v_cli_u, 'validar')) = 'H1908'
           and (v_cli2_u is null or v_cli2_u = v_cli_u
                or pg_temp.codigo(format('select public.hu19_responder_reporte(%L, %L, %L, null, null)', v_rep, v_cli2_u, 'validar')) = 'H1908'));
    r := r || jsonb_build_object('F03_decision_no_valida',
           pg_temp.codigo(format('select public.hu19_responder_reporte(%L, %L, %L, null, null)', v_rep, v_cli_u, 'aprobar')) = 'H1904'
           and pg_temp.codigo(format('select public.hu19_responder_reporte(%L, %L, null, null, null)', v_rep, v_cli_u)) = 'H1904');
    r := r || jsonb_build_object('F04_desacuerdo_exige_comentario',
           pg_temp.codigo_y_hint(format('select public.hu19_responder_reporte(%L, %L, %L, null, null)', v_rep, v_cli_u, 'desacuerdo')) = 'H1906|comentario'
           and pg_temp.codigo_y_hint(format('select public.hu19_responder_reporte(%L, %L, %L, %L, null)', v_rep, v_cli_u, 'desacuerdo', '   ')) = 'H1906|comentario');
    r := r || jsonb_build_object('F05_marca_ajena_no_cambia_nada',
           pg_temp.codigo(format('select public.hu19_responder_reporte(%L, %L, %L, null, %L::jsonb)', v_rep, v_cli_u, 'validar',
                                 jsonb_build_array(jsonb_build_object('diferencia_id', gen_random_uuid())))) = 'H1909'
           and pg_temp.codigo(format('select public.hu19_responder_reporte(%L, %L, %L, null, %L::jsonb)', v_rep, v_cli_u, 'validar',
                                     jsonb_build_array(jsonb_build_object('diferencia_id', 'no-es-un-uuid')))) = 'H1909'
           and pg_temp.codigo(format('select public.hu19_responder_reporte(%L, %L, %L, null, %L::jsonb)', v_rep, v_cli_u, 'validar', '{"no":"es un arreglo"}')) = 'H1904'
           and (select estado = 'confirmado_conductor' and respondido_at is null from reportes_comparativos where id = v_rep)
           and (select not marca_cliente from comparativo_diferencias where id = d1));

    -- ---- F06 · validar con observaciones y señalando una diferencia ------------------------------------------------------------------
    v_clave := 'F06';
    x := public.hu19_responder_reporte(v_rep, v_cli_u, 'validar', '  Observación de prueba  ',
                                       jsonb_build_array(jsonb_build_object('diferencia_id', d1, 'comentario', 'No coincide con lo que vi')));
    r := r || jsonb_build_object('F06_validar_con_observaciones',
           (x ->> 'estado') = 'validado_cliente' and not (x ->> 'repetida')::boolean and (x ->> 'con_observaciones')::boolean and (x ->> 'marcas')::int = 1
           and (select c.estado = 'validado_cliente' and c.respondido_por = v_cli_u and c.respondido_at is not null and c.con_observaciones
                       and c.comentario_cliente = 'Observación de prueba' and c.escalado_at is null
                  from reportes_comparativos c where c.id = v_rep)
           and (select d.marca_cliente and d.comentario_cliente = 'No coincide con lo que vi' from comparativo_diferencias d where d.id = d1));

    -- ---- F07–F08 · una sola respuesta ------------------------------------------------------------------------------------------------------
    v_clave := 'F07–F08';
    select respondido_at into v_t0 from reportes_comparativos where id = v_rep;
    y := public.hu19_responder_reporte(v_rep, v_cli_u, 'validar', 'otro texto que NO debe guardarse', null);
    r := r || jsonb_build_object('F07_validar_es_idempotente',
           (y ->> 'estado') = 'validado_cliente' and (y ->> 'repetida')::boolean
           and (select c.respondido_at = v_t0 and c.comentario_cliente = 'Observación de prueba' from reportes_comparativos c where c.id = v_rep));
    r := r || jsonb_build_object('F08_otra_decision_ya_registrada',
           pg_temp.codigo(format('select public.hu19_responder_reporte(%L, %L, %L, %L, null)', v_rep, v_cli_u, 'desacuerdo', 'ahora no estoy de acuerdo')) = 'H1910');

    -- ---- F09 · el reporte validado es definitivo ----------------------------------------------------------------------------------------------
    v_clave := 'F09';
    r := r || jsonb_build_object('F09_validado_es_inmutable',
           pg_temp.codigo(format('update reportes_comparativos set estado = %L where id = %L', 'con_desacuerdo', v_rep)) = 'H1902'
           and pg_temp.codigo(format('update reportes_comparativos set comentario_cliente = %L where id = %L', 'otro', v_rep)) = 'H1902'
           and pg_temp.codigo(format('update comparativo_diferencias set marca_cliente = false where id = %L', d1)) = 'H1904'
           and pg_temp.codigo(format('update comparativo_diferencias set comentario_cliente = %L where id = %L', 'otro', d1)) = 'H1904'
           and pg_temp.codigo(format('delete from reportes_comparativos where id = %L', v_rep)) = 'H1902'
           -- La anonimización (HU33) sí puede poner en NULL los textos libres, aun en un reporte definitivo.
           and pg_temp.codigo(format('update reportes_comparativos set comentario_cliente = null where id = %L', v_rep)) = 'OK'
           and pg_temp.codigo(format('update comparativo_diferencias set comentario_cliente = null, comentario_conductor = null where id = %L', d1)) = 'OK');

    -- ---- F19 · el conductor entrega con el reporte VALIDADO: pasa (con o sin la migración E) y la señal habilita el cobro -----------------------------
    v_clave := 'F19';
    r := r || jsonb_build_object('F19a_senal_validado_sin_entrega_no_habilita',
           (select s.reporte_estado = 'validado_cliente' and s.reporte_resuelto_at is not null and s.cobro_habilitado = false from public.hu19_senal_cobro(v_serv) s));
    perform public.cambiar_estado_servicio(v_serv, 'en_camino_regreso', 'vehiculo_entregado', v_cond_u, 'conductor', null, null);
    r := r || jsonb_build_object('F19_senal_validado_y_entregado_habilita_el_cobro',
           (select s.reporte_estado = 'validado_cliente' and s.entregado_por_rol = 'conductor' and s.entregado_por_bypass is false
                   and s.vehiculo_entregado_at is not null and s.cobro_habilitado
              from public.hu19_senal_cobro(v_serv) s));

    -- ---- F25 · métricas del administrador ---------------------------------------------------------------------------------------------------------------
    v_clave := 'F25';
    x := public.hu19_metricas_servicio(v_serv);
    r := r || jsonb_build_object('F25_metricas_del_servicio',
           (x ->> 'estado') = 'validado_cliente' and (x ->> 'generado_por') = 'manual' and (x -> 'diferencias' ->> 'agregadas_a_mano')::int = 1
           and (x -> 'diferencias' ->> 'marcadas_por_cliente')::int = 1 and (x ->> 'con_observaciones')::boolean
           and (x ->> 'segundos_hasta_respuesta')::bigint >= 0 and (x -> 'segundos_hasta_resolucion') = 'null'::jsonb
           and public.hu19_metricas_servicio(gen_random_uuid()) = jsonb_build_object('reporte_id', null));

    -- ================= SERVICIO 2 · el cliente NO ESTÁ DE ACUERDO y el administrador resuelve =================
    v_clave := 'armar el servicio 2';
    if v_serv2 is null or v_cli2_u is null then
      r := r || jsonb_build_object(
        'F10_desacuerdo_escala', 'omitida: no hay un segundo servicio sin inspecciones (con cliente)',
        'F11_resolver_exige_administrador', 'omitida: no hay un segundo servicio sin inspecciones (con cliente)',
        'F12_resolver_motivo_corto', 'omitida: no hay un segundo servicio sin inspecciones (con cliente)',
        'F13_resolver_y_es_idempotente', 'omitida: no hay un segundo servicio sin inspecciones (con cliente)',
        'F14_resolver_solo_un_desacuerdo', 'omitida: no hay un segundo servicio sin inspecciones (con cliente)',
        'F15_resuelto_es_inmutable', 'omitida: no hay un segundo servicio sin inspecciones (con cliente)',
        'F20_senal_resuelto_entregado_y_bypass', 'omitida: no hay un segundo servicio sin inspecciones (con cliente)',
        'F21b_es426_con_desacuerdo_sin_resolver', 'omitida: no hay un segundo servicio sin inspecciones (con cliente)',
        'F22_es426_pasa_con_validado_y_resuelto', 'omitida: no hay un segundo servicio sin inspecciones (con cliente)',
        'F25b_metricas_con_resolucion', 'omitida: no hay un segundo servicio sin inspecciones (con cliente)',
        'F23_admin_con_motivo_pasa_sin_reporte_validado', 'omitida: no hay un segundo servicio sin inspecciones (con cliente)');
    else
      a2 := pg_temp.armar(v_serv2, v_cond, v_cond_u, v_cli2_u);
      x := public.hu19_crear_reporte(v_serv2, v_todos, false);
      v_rep2 := (x ->> 'id')::uuid;
      x := public.hu19_agregar_diferencia(v_rep2, 'capo', v_cond_u, 'rayon', null, null);
      d2 := (x ->> 'id')::uuid;
      perform public.hu19_marcar_angulos_sin_diferencias(v_rep2, v_cond_u);
      perform public.hu19_confirmar_reporte(v_rep2, v_cond_u);

      -- ---- F10 · desacuerdo: queda escalado ---------------------------------------------------------------------------------------------------------------
      v_clave := 'F10';
      x := public.hu19_responder_reporte(v_rep2, v_cli2_u, 'desacuerdo', 'No estoy de acuerdo con el rayón', null);
      r := r || jsonb_build_object('F10_desacuerdo_escala',
             (x ->> 'estado') = 'con_desacuerdo' and (x ->> 'con_observaciones')::boolean
             and (select c.estado = 'con_desacuerdo' and c.respondido_por = v_cli2_u and c.respondido_at is not null and c.escalado_at is not null
                         and c.comentario_cliente = 'No estoy de acuerdo con el rayón' and c.resuelto_at is null
                    from reportes_comparativos c where c.id = v_rep2)
             and (public.hu19_responder_reporte(v_rep2, v_cli2_u, 'desacuerdo', 'otro texto', null) ->> 'repetida')::boolean
             and pg_temp.codigo(format('select public.hu19_responder_reporte(%L, %L, %L, null, null)', v_rep2, v_cli2_u, 'validar')) = 'H1910'
             and (select s.reporte_estado = 'con_desacuerdo' and s.cobro_habilitado = false from public.hu19_senal_cobro(v_serv2) s));

      -- ---- F21b · ES426 con el desacuerdo sin resolver ------------------------------------------------------------------------------------------------------
      v_clave := 'F21b';
      if v_es426 then
        r := r || jsonb_build_object('F21b_es426_con_desacuerdo_sin_resolver',
               pg_temp.codigo_y_hint(format('select public.cambiar_estado_servicio(%L, %L, %L, %L, %L, null, null)',
                                            v_serv2, 'en_camino_regreso', 'vehiculo_entregado', v_cond_u, 'conductor')) = 'ES426|reporte_comparativo_no_validado');
      else
        r := r || jsonb_build_object('F21b_es426_con_desacuerdo_sin_resolver', 'omitida: la migración E (ES426) no está ejecutada');
      end if;

      -- ---- F23 · el administrador entrega con motivo aunque el reporte esté en desacuerdo (pasa con o sin la migración E) ----------------------------
      v_clave := 'F23';
      if v_adm is null then
        r := r || jsonb_build_object('F23_admin_con_motivo_pasa_sin_reporte_validado', 'omitida: no hay ningún administrador en la base');
      else
        perform public.cambiar_estado_servicio(v_serv2, 'en_camino_regreso', 'vehiculo_entregado', v_adm, 'admin', 'Entrega con bypass de prueba (HU19)', null);
        r := r || jsonb_build_object('F23_admin_con_motivo_pasa_sin_reporte_validado',
               (select s.entregado_por_bypass is true and s.cobro_habilitado = false and s.reporte_estado = 'con_desacuerdo'
                  from public.hu19_senal_cobro(v_serv2) s));
      end if;
      update servicios set estado = 'en_camino_regreso' where id = v_serv2;   -- se vuelve atrás (solo para esta prueba)

      -- ---- F11–F12 · resolver ----------------------------------------------------------------------------------------------------------------------------------------
      v_clave := 'F11–F12';
      r := r || jsonb_build_object('F11_resolver_exige_administrador',
             pg_temp.codigo(format('select public.hu19_resolver_desacuerdo(%L, %L, %L)', v_rep2, v_cond_u, 'Motivo suficientemente largo')) = 'H1910'
             and pg_temp.codigo(format('select public.hu19_resolver_desacuerdo(%L, %L, %L)', v_rep2, v_cli2_u, 'Motivo suficientemente largo')) = 'H1910'
             and pg_temp.codigo(format('select public.hu19_resolver_desacuerdo(%L, null, %L)', v_rep2, 'Motivo suficientemente largo')) = 'H1910'
             and (select estado = 'con_desacuerdo' from reportes_comparativos where id = v_rep2));
      if v_adm is null then
        r := r || jsonb_build_object('F12_resolver_motivo_corto', 'omitida: no hay ningún administrador en la base',
                                     'F13_resolver_y_es_idempotente', 'omitida: no hay ningún administrador en la base',
                                     'F14_resolver_solo_un_desacuerdo', 'omitida: no hay ningún administrador en la base',
                                     'F15_resuelto_es_inmutable', 'omitida: no hay ningún administrador en la base',
                                     'F20_senal_resuelto_entregado_y_bypass', 'omitida: no hay ningún administrador en la base',
                                     'F22_es426_pasa_con_validado_y_resuelto', 'omitida: no hay ningún administrador en la base',
                                     'F25b_metricas_con_resolucion', 'omitida: no hay ningún administrador en la base');
      else
        r := r || jsonb_build_object('F12_resolver_motivo_corto',
               pg_temp.codigo_y_hint(format('select public.hu19_resolver_desacuerdo(%L, %L, null)', v_rep2, v_adm)) = 'H1906|motivo'
               and pg_temp.codigo_y_hint(format('select public.hu19_resolver_desacuerdo(%L, %L, %L)', v_rep2, v_adm, 'corto')) = 'H1906|motivo'
               and pg_temp.codigo_y_hint(format('select public.hu19_resolver_desacuerdo(%L, %L, %L)', v_rep2, v_adm, repeat('x', 501))) = 'H1906|motivo');

        -- ---- F13 · resolver y repetir ------------------------------------------------------------------------------------------------------------------------------
        v_clave := 'F13';
        x := public.hu19_resolver_desacuerdo(v_rep2, v_adm, '  Resuelto tras revisar las fotos con ambas partes  ');
        y := public.hu19_resolver_desacuerdo(v_rep2, v_adm, 'Otro motivo que NO debe guardarse');
        r := r || jsonb_build_object('F13_resolver_y_es_idempotente',
               (x ->> 'estado') = 'resuelto_admin' and not (x ->> 'repetida')::boolean and (y ->> 'repetida')::boolean
               and (select c.estado = 'resuelto_admin' and c.resuelto_por = v_adm and c.resuelto_at is not null
                           and c.motivo_resolucion = 'Resuelto tras revisar las fotos con ambas partes' and c.escalado_at is not null
                      from reportes_comparativos c where c.id = v_rep2)
               and (public.hu19_responder_reporte(v_rep2, v_cli2_u, 'desacuerdo', null, null) ->> 'repetida')::boolean
               and pg_temp.codigo(format('select public.hu19_responder_reporte(%L, %L, %L, null, null)', v_rep2, v_cli2_u, 'validar')) = 'H1910');

        -- ---- F14 · solo se resuelve un desacuerdo ------------------------------------------------------------------------------------------------------------------
        v_clave := 'F14';
        r := r || jsonb_build_object('F14_resolver_solo_un_desacuerdo',
               pg_temp.codigo(format('select public.hu19_resolver_desacuerdo(%L, %L, %L)', v_rep, v_adm, 'Motivo suficientemente largo')) = 'H1903'
               and pg_temp.codigo(format('select public.hu19_resolver_desacuerdo(%L, %L, %L)', gen_random_uuid(), v_adm, 'Motivo suficientemente largo')) = 'H1908'
               and (select estado = 'validado_cliente' from reportes_comparativos where id = v_rep));

        -- ---- F15 · el reporte resuelto es definitivo ---------------------------------------------------------------------------------------------------------------------
        v_clave := 'F15';
        r := r || jsonb_build_object('F15_resuelto_es_inmutable',
               pg_temp.codigo(format('update reportes_comparativos set estado = %L where id = %L', 'con_desacuerdo', v_rep2)) = 'H1902'
               and pg_temp.codigo(format('update reportes_comparativos set motivo_resolucion = %L where id = %L', 'otro motivo distinto', v_rep2)) = 'H1902'
               and pg_temp.codigo(format('update comparativo_diferencias set estado = %L where id = %L', 'descartada', d2)) = 'H1904'
               and pg_temp.codigo(format('delete from reportes_comparativos where id = %L', v_rep2)) = 'H1902'
               and pg_temp.codigo(format('update reportes_comparativos set comentario_cliente = null where id = %L', v_rep2)) = 'OK');

        -- ---- F22 / F20 · el conductor entrega con el reporte RESUELTO; el bypass posterior queda marcado y el cobro sigue habilitado ----------------------
        v_clave := 'F22/F20';
        perform public.cambiar_estado_servicio(v_serv2, 'en_camino_regreso', 'vehiculo_entregado', v_cond_u, 'conductor', null, null);
        if v_es426 then
          r := r || jsonb_build_object('F22_es426_pasa_con_validado_y_resuelto',
                 (select s.reporte_estado = 'resuelto_admin' and s.entregado_por_rol = 'conductor' and s.entregado_por_bypass is false and s.cobro_habilitado
                    from public.hu19_senal_cobro(v_serv2) s)
                 and (select s.reporte_estado = 'validado_cliente' and s.entregado_por_rol = 'conductor' and s.cobro_habilitado
                        from public.hu19_senal_cobro(v_serv) s));
        else
          r := r || jsonb_build_object('F22_es426_pasa_con_validado_y_resuelto', 'omitida: la migración E (ES426) no está ejecutada');
        end if;
        update servicios set estado = 'en_camino_regreso' where id = v_serv2;   -- se vuelve atrás (solo para esta prueba)
        perform public.cambiar_estado_servicio(v_serv2, 'en_camino_regreso', 'vehiculo_entregado', v_adm, 'admin', 'Entrega con bypass de prueba (HU19)', null);
        r := r || jsonb_build_object('F20_senal_resuelto_entregado_y_bypass',
               (select s.reporte_estado = 'resuelto_admin' and s.reporte_resuelto_at is not null and s.entregado_por_bypass is true
                       and s.entregado_por_rol = 'admin' and s.cobro_habilitado
                  from public.hu19_senal_cobro(v_serv2) s));
        x := public.hu19_metricas_servicio(v_serv2);
        r := r || jsonb_build_object('F25b_metricas_con_resolucion',
               (x ->> 'estado') = 'resuelto_admin' and (x ->> 'segundos_hasta_resolucion')::bigint >= 0 and (x ->> 'motivo_resolucion') is not null);
      end if;
    end if;

    -- ---- F24 · la matriz de transiciones no cambió (86 filas, el mismo hash que verificó HU18) ----------------------------------------------
    v_clave := 'F24';
    r := r || jsonb_build_object('F24_matriz_86_filas',
           (select count(*) = 86 from public.transiciones_estado)
           and (select md5(string_agg(t.origen::text || '>' || t.destino::text || ':' || t.rol || ':' || t.requiere_motivo::text, ','
                                      order by t.origen, t.destino, t.rol collate "C")) = 'b4ec1fd26c3f510886b1175a90ef7af2' from public.transiciones_estado t));

    -- ---- F26 · notificaciones: los cuatro tipos nuevos entran; uno desconocido, no -------------------------------------------------------------------------
    v_clave := 'F26';
    r := r || jsonb_build_object('F26_notificaciones_cuatro_tipos_nuevos',
           (select bool_and(pg_temp.codigo(format('insert into notificaciones (user_id, servicio_id, tipo, titulo, texto, ruta) values (%L, %L, %L, %L, %L, %L)',
                                                  v_cli_u, v_serv, t, 'Título', 'Texto', '/servicios/prueba')) = 'OK')
              from unnest(array['comparativo_confirmado', 'comparativo_validado', 'comparativo_desacuerdo', 'comparativo_resuelto']) t)
           and pg_temp.codigo(format('insert into notificaciones (user_id, servicio_id, tipo, titulo, texto, ruta) values (%L, %L, %L, %L, %L, %L)',
                                     v_cli_u, v_serv, 'comparativo_inventado', 'Título', 'Texto', '/servicios/prueba')) = '23514'
           and pg_temp.codigo(format('insert into notificaciones (user_id, servicio_id, tipo, titulo, texto, ruta) values (%L, %L, %L, %L, %L, %L)',
                                     v_cli_u, v_serv, 'reporte_enviado', 'Título', 'Texto', '/servicios/prueba')) = 'OK');

    -- ---- F27 · permisos de las funciones de la D ---------------------------------------------------------------------------------------------------------------
    v_clave := 'F27';
    r := r || jsonb_build_object('F27_permisos_de_la_d',
           (select bool_and(p.prosecdef and has_function_privilege('service_role', p.oid, 'execute')
                            and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute'))
              from pg_proc p where p.pronamespace = 'public'::regnamespace
                and p.proname in ('hu19_responder_reporte', 'hu19_resolver_desacuerdo', 'hu19_senal_cobro', 'hu19_metricas_servicio'))
           and (select count(*) = 4 from pg_proc p where p.pronamespace = 'public'::regnamespace
                and p.proname in ('hu19_responder_reporte', 'hu19_resolver_desacuerdo', 'hu19_senal_cobro', 'hu19_metricas_servicio')));

    -- ---- F28 · CASCADA con reportes terminales: borrar los servicios (validado y resuelto) borra todo SIN error ----------------------------------------------
    v_clave := 'F28';
    -- Un fallo aquí NO se oculta como «omitida»: si un candado de un reporte terminal impide la cascada, el diseño se corrige (design §2.7).
    begin
      delete from servicios where id = v_serv;
      if v_serv2 is not null then delete from servicios where id = v_serv2; end if;
      set constraints all immediate;
      r := r || jsonb_build_object('F28_cascada_con_reportes_terminales',
             not exists (select 1 from reportes_comparativos where servicio_id in (v_serv, coalesce(v_serv2, v_serv)))
             and not exists (select 1 from comparativo_angulos where reporte_id in (v_rep, coalesce(v_rep2, v_rep)))
             and not exists (select 1 from comparativo_diferencias where reporte_id in (v_rep, coalesce(v_rep2, v_rep)))
             and not exists (select 1 from inspecciones where servicio_id in (v_serv, coalesce(v_serv2, v_serv))));
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_det = message_text;
      r := r || jsonb_build_object('F28_cascada_con_reportes_terminales', 'FALLO [' || v_state || ']: ' || left(v_det, 100));
    end;

    raise exception 'resultado' using errcode = 'ES998', detail = r::text;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail, v_msg = message_text, v_ctx = pg_exception_context;
    if v_state = 'ES998' then return v_det::jsonb; end if;
    if v_state = 'ES997' then return jsonb_build_object('omitida', v_msg); end if;
    -- Cualquier otra excepción: dónde ocurrió (la clave en curso y la línea de la función), qué fue y lo ya anotado.
    return jsonb_build_object('error_inesperado', jsonb_build_object('clave_en_curso', v_clave, 'sqlstate', v_state,
                              'mensaje', left(v_msg, 300), 'contexto', left(v_ctx, 900)), 'parcial', r);
  end;
end $f$;

create temp table t_resultado on commit drop as select pg_temp.probar() as j;

-- Criterio de la prueba: una LISTA EXPLÍCITA de claves esperadas. Una clave que falta (porque su bloque falló antes de anotarla) NO cuenta como éxito:
-- sale en «claves_faltantes» y deja ok = false. Cada clave debe valer true o empezar por «omitida:». Las claves de ES426 (F21, F21b, F22) salen «omitidas»
-- mientras la migración E no esté ejecutada; F10–F15, F20, F22 y F23 también pueden salir «omitidas» si falta un segundo servicio sin inspecciones o un
-- administrador. Un FALLO de F28 (cascada) vale false: es un defecto del diseño, no una omisión.
with e as (
  select array[
    'F01_responder_antes_de_confirmar_es_inexistente',
    'F16_senal_servicio_sin_reporte',
    'F17_senal_con_borrador_no_habilita',
    'F21_es426_conductor_sin_reporte_validado',
    'F18_bypass_sin_reporte_validado',
    'F17b_senal_confirmado_no_habilita',
    'F02_responder_usuario_ajeno_es_inexistente',
    'F03_decision_no_valida',
    'F04_desacuerdo_exige_comentario',
    'F05_marca_ajena_no_cambia_nada',
    'F06_validar_con_observaciones',
    'F07_validar_es_idempotente',
    'F08_otra_decision_ya_registrada',
    'F09_validado_es_inmutable',
    'F19a_senal_validado_sin_entrega_no_habilita',
    'F19_senal_validado_y_entregado_habilita_el_cobro',
    'F25_metricas_del_servicio',
    'F10_desacuerdo_escala',
    'F21b_es426_con_desacuerdo_sin_resolver',
    'F23_admin_con_motivo_pasa_sin_reporte_validado',
    'F11_resolver_exige_administrador',
    'F12_resolver_motivo_corto',
    'F13_resolver_y_es_idempotente',
    'F14_resolver_solo_un_desacuerdo',
    'F15_resuelto_es_inmutable',
    'F22_es426_pasa_con_validado_y_resuelto',
    'F20_senal_resuelto_entregado_y_bypass',
    'F25b_metricas_con_resolucion',
    'F24_matriz_86_filas',
    'F26_notificaciones_cuatro_tipos_nuevos',
    'F27_permisos_de_la_d',
    'F28_cascada_con_reportes_terminales'
  ]::text[] as claves
)
select jsonb_build_object(
  'resultado', t.j,
  'claves_esperadas', cardinality(e.claves),
  'claves_faltantes', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from unnest(e.claves) k where not (t.j ? k)),
  'claves_con_fallo', (select coalesce(jsonb_agg(x.k order by x.k), '[]'::jsonb)
                         from jsonb_each(t.j) x(k, v)
                        where x.k = any (e.claves) and not (x.v::text = 'true' or x.v::text like '"omitida:%')),
  'claves_omitidas', (select coalesce(jsonb_agg(x.k order by x.k), '[]'::jsonb)
                        from jsonb_each(t.j) x(k, v) where x.v::text like '"omitida:%'),
  'ok', (t.j ?& e.claves)
        and not exists (select 1 from jsonb_each(t.j) x(k, v)
                         where x.k = any (e.claves) and not (x.v::text = 'true' or x.v::text like '"omitida:%'))
) as hu19_prueba_ejecutable_19b from t_resultado t cross join e;

rollback;
