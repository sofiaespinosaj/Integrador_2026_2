-- ============================================================
-- HU18 · PRUEBA EJECUTABLE — BEGIN … ROLLBACK, sin datos personales y sin dejar ningún cambio   (NO EJECUTADA — la ejecuta Sofía)
--
-- Cuándo: después de las migraciones A y B (casos E01–E72). Los casos del candado ES425 (E40–E47) solo valen con la migración C aplicada;
-- antes salen «omitida: migración C sin aplicar» (como C01–C03 de HU15), y son un resultado válido.
-- Qué usa: UN servicio SIN ninguna inspección (y, si existe, un SEGUNDO servicio sin inspección para E55/E56), su conductor, otro
-- conductor, su cliente y un administrador, que YA existen. Solo lee sus ids dentro de la función y NO los devuelve. Todo lo que
-- crea (inspecciones inicial y final, fotos, excepciones) y los DELETE de la prueba de cascada corren dentro de UNA transacción
-- que termina en un error centinela (ES998): nada llega a quedar guardado. Y el script entero termina en ROLLBACK. Si falta un
-- servicio, un segundo conductor o un cliente, dice «omitida» en vez de inventar datos.
-- Si tu editor solo muestra el resultado de la última sentencia, ejecuta desde BEGIN hasta el SELECT final SIN el ROLLBACK y luego
-- ejecuta ROLLBACK.
--
-- Casos (la lista exacta está al final, en `claves`):
--   E01–E03   la final nace en curso y es única por servicio; la inicial queda intacta
--   E10–E15   registrar excepciones: idempotente, motivo de lista cerrada (función y CHECK), ángulo no exigido, otra excepción
--             activa, ángulo con toma confirmada, tope inválido; E12c: un NULL en las listas (o en el ángulo) no se salta «exigido»
--   E16–E17   TOPE: no deja la cuarta; el conteo es EFECTIVO (una excepción cuyo ángulo ya tiene toma confirmada deja de contar:
--             registrar una excepción, confirmar una toma en ese ángulo y poder registrar otra sin superar el tope)
--   E24–E25   cierre: tope inválido; más activas efectivas que el tope no cierra
--   E26–E28   retirar (no borra, idempotente, inexistente, volver a registrar), datos fijos, sin DELETE ni TRUNCATE
--   E40–E47   candado ES425 (migración C): el conductor sin final cerrada → ES425; admin sin motivo → ES400 y con motivo pasa y queda en el
--             historial; el conductor con la final cerrada pasa y repetir es «idempotente»; el conductor hacia otros destinos no se afecta; matriz
--             de 86 filas con el mismo hash; la función sigue ejecutable solo por service_role
--   E54       comparativo para HU19: cero filas sin final cerrada
--   E20–E23   cierre: faltan sin efectos; cierra con actor, hora y versión; sustituidas quedan retiradas; pendientes descartadas;
--             idempotente
--   E30–E34   inmutabilidad de la final cerrada (fotos, excepciones, cabecera)
--   E50–E53   comparativo: comparable, no comparable, sin base inicial, una fila por ángulo
--   E55–E56   servicio SIN inspección inicial (D17): todo «sin_base_inicial» y solo se exigen las 10 obligatorias
--   E60–E63   D21: anonimizar_cuenta con una final cerrada NO falla; las dos sentencias de anonimización pasan; otras columnas y
--             texto nuevo se bloquean en la final y siguen libres en la inicial (no regresión)
--   E70–E72   permisos: RLS (conductor asignado y admin leen; otro conductor y cliente no), la app no escribe ni llama a las
--             funciones; privilegios efectivos de la tabla
--   E38       cascada: borrar el servicio borra la final, sus fotos y sus excepciones
-- Esperado: ok = true y claves_faltantes = [] y claves_con_fallo = [].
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

-- La plantilla v1 vive en el backend; aquí se repiten los ids SOLO para la prueba.
create function pg_temp.obligatorios() returns text[] language sql as $f$
  select array['frontal', 'trasera', 'lateral_izquierdo', 'lateral_derecho', 'capo', 'rueda_delantera_izquierda',
               'rueda_delantera_derecha', 'rueda_trasera_izquierda', 'rueda_trasera_derecha', 'tablero']
$f$;
create function pg_temp.opcionales() returns text[] language sql as $f$
  select array['asientos', 'baul', 'habitaculo']
$f$;

create function pg_temp.reg(p_fin uuid, p_ang text, p_mot text, p_actor uuid, p_max integer default 3) returns jsonb
language sql as $f$
  select public.hu18_registrar_excepcion(p_fin, p_ang, p_mot, p_actor, pg_temp.obligatorios(), pg_temp.opcionales(), p_max)
$f$;

create function pg_temp.cer(p_fin uuid, p_actor uuid, p_max integer default 3) returns jsonb
language sql as $f$
  select public.hu18_cerrar_inspeccion_final(p_fin, p_actor, pg_temp.obligatorios(), pg_temp.opcionales(), 1, p_max)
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

-- Pone un texto en correcciones_cliente y observaciones_conductor (el tipo de las columnas se lee de la base). El texto es un parámetro:
-- el trigger de D21 deja pasar un UPDATE que no cambia ningún valor, así que para probar el bloqueo hay que escribir un texto DISTINTO
-- del que ya tienen las columnas.
create function pg_temp.poner_texto(p_insp uuid, p_valor text default 'prueba') returns void
language plpgsql as $f$
declare
  c text;
  t text;
  v text;
begin
  foreach c in array array['correcciones_cliente', 'observaciones_conductor'] loop
    select data_type into t from information_schema.columns
     where table_schema = 'public' and table_name = 'inspecciones' and column_name = c;
    v := case when t in ('json', 'jsonb') then quote_literal(json_build_object('nota', p_valor)::text) || '::' || t else quote_literal(p_valor) end;
    execute format('update public.inspecciones set %I = %s where id = %L', c, v, p_insp);
  end loop;
end $f$;

-- Llama al motor de HU09 (cambiar_estado_servicio) con textos para los estados. Devuelve su jsonb o lanza su error.
create function pg_temp.mover(p_serv uuid, p_esp text, p_dest text, p_actor uuid, p_rol text, p_motivo text default null) returns jsonb
language sql as $f$
  select public.cambiar_estado_servicio(p_serv, p_esp::estado_servicio, p_dest::estado_servicio, p_actor, p_rol, p_motivo, null)
$f$;

-- Devuelve el SQLSTATE y el hint (separados por «|») con los que falla una llamada al motor, o 'OK' si no falla. Todo se revierte.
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
  v_adm_u    uuid;
  v_ini      uuid;
  v_fin      uuid;
  v_fin2     uuid;
  v_exc_tab  uuid;
  v_exc_ase  uuid;
  v_exc_li   uuid;
  v_exc_ld   uuid;
  v_prep     boolean := false;
  v_c        boolean := false;
  v_sol      uuid := gen_random_uuid();
  v_exc_tra  uuid;
  v_ang      text;
  x          jsonb;
  y          jsonb;
  v_state    text;
  v_det      text;
  v_texto_ok boolean := false;
  v_todos    text[];
  v_cab      text[];
  v_n        bigint;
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
    select s.cliente_id, cl.user_id into v_cli, v_cli_u from servicios s join clientes cl on cl.id = s.cliente_id where s.id = v_serv;
    select a.user_id into v_adm_u from administradores a order by a.user_id limit 1;
    if v_cond_u is null or v_otro_u is null or v_cli_u is null then
      raise exception 'omitida: falta conductor, segundo conductor o cliente' using errcode = 'ES997';
    end if;
    update servicios set conductor_id = v_cond where id = v_serv;          -- se revierte con el centinela

    -- Inspección INICIAL cerrada: 10 obligatorias + «asientos» confirmadas; «baul» y «habitaculo» SIN foto inicial.
    insert into inspecciones (servicio_id, tipo) values (v_serv, 'inicial') returning id into v_ini;
    foreach v_ang in array (pg_temp.obligatorios() || array['asientos']) loop
      perform pg_temp.tomar(v_ini, v_ang, v_cond_u, true);
    end loop;
    perform public.hu13_cerrar_inspeccion(v_ini, v_cond_u, pg_temp.obligatorios(), 1);

    -- ---- E01–E03 · la final ---------------------------------------------------------------------------------------
    insert into inspecciones (servicio_id, tipo) values (v_serv, 'final') returning id into v_fin;
    r := r || jsonb_build_object('E01_final_unica_por_servicio',
           pg_temp.codigo(format('insert into inspecciones (servicio_id, tipo) values (%L, %L)', v_serv, 'final')) = '23505');
    r := r || jsonb_build_object('E02_inicial_intacta',
           (select i.estado from inspecciones i where i.id = v_ini) = 'cerrada');
    r := r || jsonb_build_object('E03_final_nace_en_curso',
           (select i.estado from inspecciones i where i.id = v_fin) = 'en_curso'
       and pg_temp.codigo(format('insert into inspecciones (servicio_id, tipo, estado) values (%L, %L, %L)', v_serv, 'final', 'cerrada')) = 'P0001');

    -- ---- E10–E15 · registrar excepciones ------------------------------------------------------------------------------
    x := pg_temp.reg(v_fin, 'tablero', 'falla_del_dispositivo', v_cond_u);
    v_exc_tab := (x -> 'excepcion' ->> 'id')::uuid;
    r := r || jsonb_build_object('E10_registrar_excepcion',
           x ->> 'repetida' = 'false'
       and (select e.estado = 'activa' and e.creada_por = v_cond_u and e.created_at is not null and e.retirada_at is null and e.retirada_por is null
              from inspeccion_excepciones e where e.id = v_exc_tab));
    y := pg_temp.reg(v_fin, 'tablero', 'falla_del_dispositivo', v_cond_u);
    r := r || jsonb_build_object('E10b_registrar_idempotente',
           y ->> 'repetida' = 'true' and (y -> 'excepcion' ->> 'id')::uuid = v_exc_tab
       and (select count(*) from inspeccion_excepciones e where e.inspeccion_id = v_fin and e.angulo = 'tablero' and e.estado = 'activa') = 1);
    r := r || jsonb_build_object('E11_motivo_fuera_de_lista',
           pg_temp.codigo(format('select pg_temp.reg(%L, %L, %L, %L)', v_fin, 'capo', 'otro', v_cond_u)) = 'H1807'
       and pg_temp.codigo(format('select pg_temp.reg(%L, %L, %L, %L)', v_fin, 'capo', 'elemento_inexistente', v_cond_u)) = 'H1807');
    r := r || jsonb_build_object('E11b_check_de_motivo_en_la_tabla',
           pg_temp.codigo(format('insert into inspeccion_excepciones (inspeccion_id, angulo, motivo, creada_por) values (%L, %L, %L, %L)',
             v_fin, 'capo', 'elemento_inexistente', v_cond_u)) = '23514');
    r := r || jsonb_build_object('E12_angulo_no_exigido_sin_base',
           pg_temp.codigo(format('select pg_temp.reg(%L, %L, %L, %L)', v_fin, 'baul', 'acceso_bloqueado', v_cond_u)) = 'H1803'
       and pg_temp.codigo(format('select pg_temp.reg(%L, %L, %L, %L)', v_fin, 'no_existe', 'acceso_bloqueado', v_cond_u)) = 'H1803');
    -- Un NULL en las listas no puede saltarse «ángulo exigido»: «asientos» es opcional CON foto inicial, pero sin lista de opcionales
    -- (NULL) no se exige y la excepción se rechaza (H1803); con obligatorias NULL el tope no es válido (P0001); un ángulo NULL también (H1803).
    r := r || jsonb_build_object('E12c_listas_nulas_no_saltan_angulo_exigido',
           pg_temp.codigo(format('select public.hu18_registrar_excepcion(%L, %L, %L, %L, %L::text[], null::text[], 3)',
             v_fin, 'asientos', 'acceso_bloqueado', v_cond_u, pg_temp.obligatorios())) = 'H1803'
       and pg_temp.codigo(format('select public.hu18_registrar_excepcion(%L, %L, %L, %L, null::text[], %L::text[], 3)',
             v_fin, 'asientos', 'acceso_bloqueado', v_cond_u, pg_temp.opcionales())) = 'P0001'
       and pg_temp.codigo(format('select public.hu18_registrar_excepcion(%L, null::text, %L, %L, %L::text[], %L::text[], 3)',
             v_fin, 'acceso_bloqueado', v_cond_u, pg_temp.obligatorios(), pg_temp.opcionales())) = 'H1803'
       and (select count(*) from inspeccion_excepciones e where e.inspeccion_id = v_fin and e.angulo = 'asientos') = 0);
    x := pg_temp.reg(v_fin, 'asientos', 'acceso_bloqueado', v_cond_u);              -- opcional CON foto inicial: sí se exige
    v_exc_ase := (x -> 'excepcion' ->> 'id')::uuid;
    r := r || jsonb_build_object('E12b_opcional_con_base_si_se_exige', x ->> 'repetida' = 'false');
    r := r || jsonb_build_object('E13_otra_excepcion_activa_en_el_angulo',
           pg_temp.codigo(format('select pg_temp.reg(%L, %L, %L, %L)', v_fin, 'tablero', 'espacio_insuficiente', v_cond_u)) = 'H1808');
    perform pg_temp.tomar(v_fin, 'capo', v_cond_u, true);
    r := r || jsonb_build_object('E14_angulo_con_toma_confirmada',
           pg_temp.codigo(format('select pg_temp.reg(%L, %L, %L, %L)', v_fin, 'capo', 'acceso_bloqueado', v_cond_u)) = 'H1804');
    r := r || jsonb_build_object('E15_tope_invalido',
           pg_temp.codigo(format('select pg_temp.reg(%L, %L, %L, %L, 10)', v_fin, 'frontal', 'acceso_bloqueado', v_cond_u)) = 'P0001'
       and pg_temp.codigo(format('select pg_temp.reg(%L, %L, %L, %L, 0)', v_fin, 'frontal', 'acceso_bloqueado', v_cond_u)) = 'P0001');

    -- ---- E16–E17 · tope y conteo EFECTIVO --------------------------------------------------------------------------------
    x := pg_temp.reg(v_fin, 'trasera', 'condiciones_inseguras', v_cond_u);          -- 3.ª activa efectiva (tablero, asientos, trasera)
    v_exc_tra := (x -> 'excepcion' ->> 'id')::uuid;
    r := r || jsonb_build_object('E16_tope_de_excepciones',
           x ->> 'repetida' = 'false'
       and pg_temp.codigo(format('select pg_temp.reg(%L, %L, %L, %L)', v_fin, 'lateral_izquierdo', 'espacio_insuficiente', v_cond_u)) = 'H1805');
    -- Se confirma una toma en «trasera»: su excepción sigue «activa» pero ya NO cuenta (el ángulo tiene foto). Cabe otra sin superar el tope.
    perform pg_temp.tomar(v_fin, 'trasera', v_cond_u, true);
    x := pg_temp.reg(v_fin, 'lateral_izquierdo', 'espacio_insuficiente', v_cond_u);
    v_exc_li := (x -> 'excepcion' ->> 'id')::uuid;
    r := r || jsonb_build_object('E17_conteo_efectivo_toma_confirmada_libera_cupo',
           x ->> 'repetida' = 'false'
       and (select e.estado from inspeccion_excepciones e where e.id = v_exc_tra) = 'activa'
       and (select count(*) from inspeccion_excepciones e where e.inspeccion_id = v_fin and e.estado = 'activa') = 4
       and pg_temp.codigo(format('select pg_temp.reg(%L, %L, %L, %L)', v_fin, 'lateral_derecho', 'acceso_bloqueado', v_cond_u)) = 'H1805');

    -- ---- E40–E42, E46 · candado ES425 con la final SIN cerrar (solo con la migración C aplicada) -------------------------------------------------
    -- Se deja el servicio en en_camino_regreso con un UPDATE de la sesión (no pasa por el motor ni por el candado de HU09, que solo frena a la app).
    v_c := exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio'
                    and position('ES425' in p.prosrc) > 0);
    if not v_c then
      foreach v_ang in array array['E40_conductor_sin_final_cerrada_es425', 'E41_admin_sin_motivo_es400', 'E42_admin_con_motivo_pasa_y_queda_en_historial',
                                   'E43_conductor_con_final_cerrada_pasa', 'E44_repetir_la_transicion_es_idempotente', 'E45_matriz_intacta_86_filas_y_hash',
                                   'E46_conductor_otros_destinos_no_se_afecta', 'E47_funcion_solo_service_role_y_con_es424_y_es425'] loop
        r := r || jsonb_build_object(v_ang, 'omitida: migración C sin aplicar');
      end loop;
    else
      update servicios set estado = 'en_camino_regreso' where id = v_serv;
      r := r || jsonb_build_object('E40_conductor_sin_final_cerrada_es425',
             pg_temp.codigo_y_hint(format('select pg_temp.mover(%L, %L, %L, %L, %L)', v_serv, 'en_camino_regreso', 'vehiculo_entregado', v_cond_u, 'conductor'))
               = 'ES425|inspeccion_final_no_cerrada'
         and (select s.estado::text from servicios s where s.id = v_serv) = 'en_camino_regreso');
      if v_adm_u is null then
        r := r || jsonb_build_object('E41_admin_sin_motivo_es400', 'omitida: no hay un administrador');
        r := r || jsonb_build_object('E42_admin_con_motivo_pasa_y_queda_en_historial', 'omitida: no hay un administrador');
      else
        r := r || jsonb_build_object('E41_admin_sin_motivo_es400',
               pg_temp.codigo_y_hint(format('select pg_temp.mover(%L, %L, %L, %L, %L)', v_serv, 'en_camino_regreso', 'vehiculo_entregado', v_adm_u, 'admin'))
                 = 'ES400|motivo');
        x := pg_temp.mover(v_serv, 'en_camino_regreso', 'vehiculo_entregado', v_adm_u, 'admin', 'Entrega autorizada sin inspección final por una falla del teléfono');
        r := r || jsonb_build_object('E42_admin_con_motivo_pasa_y_queda_en_historial',
               x ->> 'resultado' = 'cambiado'
           and exists (select 1 from historial_estados h where h.servicio_id = v_serv and h.estado::text = 'vehiculo_entregado'
                        and h.rol = 'admin' and h.actor = v_adm_u and h.motivo is not null));
        update servicios set estado = 'en_camino_regreso' where id = v_serv;
      end if;
      -- E46: el candado solo mira vehiculo_entregado; el conductor sigue pasando de lavado_terminado a en_camino_regreso sin final cerrada.
      update servicios set estado = 'lavado_terminado' where id = v_serv;
      x := pg_temp.mover(v_serv, 'lavado_terminado', 'en_camino_regreso', v_cond_u, 'conductor');
      r := r || jsonb_build_object('E46_conductor_otros_destinos_no_se_afecta', x ->> 'resultado' = 'cambiado');
      update servicios set estado = 'en_camino_regreso' where id = v_serv;
    end if;

    -- ---- E24–E25 · el cierre y el tope -----------------------------------------------------------------------------------------
    r := r || jsonb_build_object('E24_cierre_tope_invalido',
           pg_temp.codigo(format('select pg_temp.cer(%L, %L, 10)', v_fin, v_cond_u)) = 'P0001'
       and pg_temp.codigo(format('select public.hu18_cerrar_inspeccion_final(%L, %L, %L::text[], %L::text[], 1, 3)',
             v_fin, v_cond_u, array['frontal', 'trasera'], pg_temp.opcionales())) = 'P0001');
    -- Una 4.ª activa EFECTIVA metida directo en la tabla (la función no la dejaría): el cierre la rechaza y la inspección sigue en curso.
    insert into inspeccion_excepciones (inspeccion_id, angulo, motivo, creada_por)
      values (v_fin, 'lateral_derecho', 'acceso_bloqueado', v_cond_u) returning id into v_exc_ld;
    r := r || jsonb_build_object('E25_cierre_falla_con_mas_activas_que_el_tope',
           pg_temp.codigo(format('select pg_temp.cer(%L, %L)', v_fin, v_cond_u)) = 'H1805'
       and (select i.estado from inspecciones i where i.id = v_fin) = 'en_curso');

    -- ---- E26–E28 · retirar, datos fijos, sin borrar ------------------------------------------------------------------------------
    select e.id into v_exc_ld from inspeccion_excepciones e where e.inspeccion_id = v_fin and e.angulo = 'lateral_derecho' and e.estado = 'activa';
    x := public.hu18_retirar_excepcion(v_fin, v_exc_ld, v_cond_u);
    r := r || jsonb_build_object('E26_retirar_no_borra',
           x ->> 'repetida' = 'false'
       and (select e.estado = 'retirada' and e.retirada_por = v_cond_u and e.retirada_at is not null
              from inspeccion_excepciones e where e.id = v_exc_ld));
    y := public.hu18_retirar_excepcion(v_fin, v_exc_ld, v_cond_u);
    r := r || jsonb_build_object('E26b_retirar_idempotente', y ->> 'repetida' = 'true');
    r := r || jsonb_build_object('E26c_retirar_inexistente',
           pg_temp.codigo(format('select public.hu18_retirar_excepcion(%L, %L, %L)', v_fin, gen_random_uuid(), v_cond_u)) = 'H1806');
    perform public.hu18_retirar_excepcion(v_fin, v_exc_ase, v_cond_u);              -- retira «asientos»; vuelve a registrarse con otro motivo
    x := pg_temp.reg(v_fin, 'asientos', 'condiciones_inseguras', v_cond_u);
    r := r || jsonb_build_object('E26d_registrar_de_nuevo_tras_retirar',
           x ->> 'repetida' = 'false'
       and (select count(*) from inspeccion_excepciones e where e.inspeccion_id = v_fin and e.angulo = 'asientos') = 2
       and (select count(*) from inspeccion_excepciones e where e.inspeccion_id = v_fin and e.angulo = 'asientos' and e.estado = 'activa') = 1);
    r := r || jsonb_build_object('E27_no_se_borra_ni_se_vacia',
           pg_temp.intentar(format('delete from inspeccion_excepciones where id = %L', v_exc_ld), null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar('truncate inspeccion_excepciones', null, 'postgres') like 'bloqueado%');
    r := r || jsonb_build_object('E28_datos_fijos',
           pg_temp.intentar(format('update inspeccion_excepciones set motivo = %L where id = %L', 'acceso_bloqueado', v_exc_tab), null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar(format('update inspeccion_excepciones set angulo = %L where id = %L', 'capo', v_exc_tab), null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar(format('update inspeccion_excepciones set estado = %L, retirada_por = null, retirada_at = null where id = %L', 'activa', v_exc_ld), null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar(format('update inspeccion_excepciones set retirada_at = now() where id = %L', v_exc_ld), null, 'postgres') like 'bloqueado%');

    -- ---- E54 · el comparativo no devuelve nada sin final CERRADA ---------------------------------------------------------------------
    r := r || jsonb_build_object('E54_comparativo_sin_final_cerrada_cero_filas',
           (select count(*) from public.hu18_comparativo_final(v_serv, v_todos)) = 0
       and (select count(*) from public.hu18_comparativo_final(gen_random_uuid(), v_todos)) = 0);

    -- ---- E20–E23 · el cierre --------------------------------------------------------------------------------------------------------------
    -- Texto en las dos columnas que borra anonimizar_cuenta (para E60–E63); si el tipo de las columnas no lo permite, esos casos salen «omitida».
    begin
      perform pg_temp.poner_texto(v_fin);
      v_texto_ok := true;
    exception when others then
      v_texto_ok := false;
    end;
    perform pg_temp.tomar(v_fin, 'baul', v_cond_u, false);                           -- toma PENDIENTE (subida): el cierre la descarta
    -- Estado: confirmadas capo y trasera; activas efectivas tablero, lateral_izquierdo, asientos; «trasera» activa pero sustituida.
    x := pg_temp.cer(v_fin, v_cond_u);
    v_cab := array['frontal', 'lateral_derecho', 'rueda_delantera_izquierda', 'rueda_delantera_derecha',
                   'rueda_trasera_izquierda', 'rueda_trasera_derecha'];
    r := r || jsonb_build_object('E20_cierre_faltan_sin_efectos',
           x ->> 'cerrada' = 'false' and x -> 'faltan' = to_jsonb(v_cab)
       and (select i.estado from inspecciones i where i.id = v_fin) = 'en_curso'
       and (select e.estado from inspeccion_excepciones e where e.id = v_exc_tra) = 'activa');
    foreach v_ang in array v_cab loop
      perform pg_temp.tomar(v_fin, v_ang, v_cond_u, true);
    end loop;
    x := pg_temp.cer(v_fin, v_cond_u);
    r := r || jsonb_build_object('E21_cierre_ok',
           x ->> 'cerrada' = 'true' and x ->> 'repetida' = 'false' and (x ->> 'excepciones')::int = 3);
    r := r || jsonb_build_object('E21b_excepcion_sustituida_queda_retirada',
           (select e.estado = 'retirada' and e.retirada_por = v_cond_u and e.retirada_at is not null
              from inspeccion_excepciones e where e.id = v_exc_tra));
    r := r || jsonb_build_object('E21c_pendientes_descartadas',
           (select f.estado from inspeccion_fotos f where f.inspeccion_id = v_fin and f.angulo = 'baul') = 'descartada');
    r := r || jsonb_build_object('E21d_cierra_con_actor_hora_y_version',
           (select i.estado = 'cerrada' and i.cerrada_por = v_cond_u and i.cerrada_at is not null and i.version_plantilla = 1
              from inspecciones i where i.id = v_fin));
    y := pg_temp.cer(v_fin, v_cond_u);
    r := r || jsonb_build_object('E22_cierre_idempotente', y ->> 'cerrada' = 'true' and y ->> 'repetida' = 'true');

    -- ---- E43–E45, E47 · candado ES425 con la final CERRADA ---------------------------------------------------------------------------------------
    if v_c then
      update servicios set estado = 'en_camino_regreso' where id = v_serv;
      x := pg_temp.mover(v_serv, 'en_camino_regreso', 'vehiculo_entregado', v_cond_u, 'conductor');
      r := r || jsonb_build_object('E43_conductor_con_final_cerrada_pasa', x ->> 'resultado' = 'cambiado' and x ->> 'estado' = 'vehiculo_entregado');
      -- Repetir la misma transición (reintento) es «idempotente». Con la final cerrada el bloque ES425 no estorba.
      y := pg_temp.mover(v_serv, 'en_camino_regreso', 'vehiculo_entregado', v_cond_u, 'conductor');
      r := r || jsonb_build_object('E44_repetir_la_transicion_es_idempotente', y ->> 'resultado' = 'idempotente');
      r := r || jsonb_build_object('E45_matriz_intacta_86_filas_y_hash',
             (select count(*) = 86 from public.transiciones_estado)
         and (select md5(string_agg(t.origen::text || '>' || t.destino::text || ':' || t.rol || ':' || t.requiere_motivo::text, ','
                                    order by t.origen, t.destino, t.rol collate "C")) = 'b4ec1fd26c3f510886b1175a90ef7af2' from public.transiciones_estado t));
      r := r || jsonb_build_object('E47_funcion_solo_service_role_y_con_es424_y_es425',
             (select p.prosecdef and position('ES424' in p.prosrc) > 0 and position('ES425' in p.prosrc) > 0
                     and has_function_privilege('service_role', p.oid, 'execute')
                     and not has_function_privilege('anon', p.oid, 'execute')
                     and not has_function_privilege('authenticated', p.oid, 'execute')
                from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio'));
    end if;

    -- ---- E30–E34 · la final cerrada no se modifica ----------------------------------------------------------------------------------
    r := r || jsonb_build_object('E30_fotos_cerradas_no_cambian',
           pg_temp.intentar(format('update inspeccion_fotos set estado = %L where inspeccion_id = %L and estado = %L', 'reemplazada', v_fin, 'confirmada'), null, 'postgres') like 'bloqueado%'
       and pg_temp.codigo(format('select public.hu13_registrar_toma(%L, %L, %L, %L, %L::jsonb, true, %L::jsonb, 8)',
             v_fin, 'capo', gen_random_uuid(), v_fin::text || '/z.jpg', '{}', '[]')) = 'H1301');
    r := r || jsonb_build_object('E31_excepciones_tras_el_cierre',
           pg_temp.codigo(format('select pg_temp.reg(%L, %L, %L, %L)', v_fin, 'frontal', 'acceso_bloqueado', v_cond_u)) = 'H1802'
       and pg_temp.codigo(format('select public.hu18_retirar_excepcion(%L, %L, %L)', v_fin, v_exc_tab, v_cond_u)) = 'H1802'
       and pg_temp.codigo(format('insert into inspeccion_excepciones (inspeccion_id, angulo, motivo, creada_por) values (%L, %L, %L, %L)',
             v_fin, 'frontal', 'acceso_bloqueado', v_cond_u)) = 'H1802'
       and pg_temp.codigo(format('update inspeccion_excepciones set estado = %L, retirada_por = %L where id = %L', 'retirada', v_cond_u, v_exc_tab)) = 'H1802');
    r := r || jsonb_build_object('E32_excepciones_cerradas_no_se_editan_ni_se_borran',
           pg_temp.intentar(format('update inspeccion_excepciones set motivo = %L where id = %L', 'acceso_bloqueado', v_exc_tab), null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar(format('delete from inspeccion_excepciones where id = %L', v_exc_tab), null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar('truncate inspeccion_excepciones', null, 'postgres') like 'bloqueado%');
    r := r || jsonb_build_object('E34_cabecera_final_no_se_modifica',
           pg_temp.intentar(format('update inspecciones set estado = %L, cerrada_por = null, cerrada_at = null where id = %L', 'en_curso', v_fin), null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar(format('delete from inspecciones where id = %L', v_fin), null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar('truncate inspecciones', null, 'postgres') like 'bloqueado%');

    -- ---- E50–E53 · lo que recibe HU19 ---------------------------------------------------------------------------------------------------------------
    r := r || jsonb_build_object('E50_comparativo_comparable',
           (select c.resultado = 'comparable' and c.foto_inicial_id is not null and c.foto_final_id is not null and c.excepcion_motivo is null
              from public.hu18_comparativo_final(v_serv, v_todos) c where c.angulo = 'capo')
       and (select c.resultado = 'comparable' from public.hu18_comparativo_final(v_serv, v_todos) c where c.angulo = 'trasera'));   -- su excepción quedó retirada
    r := r || jsonb_build_object('E51_comparativo_no_comparable',
           (select c.resultado = 'no_comparable' and c.excepcion_motivo = 'espacio_insuficiente' and c.foto_final_id is null and c.foto_inicial_id is not null
              from public.hu18_comparativo_final(v_serv, v_todos) c where c.angulo = 'lateral_izquierdo')
       and (select c.resultado = 'no_comparable' and c.excepcion_motivo = 'falla_del_dispositivo'
              from public.hu18_comparativo_final(v_serv, v_todos) c where c.angulo = 'tablero')
       and (select c.resultado = 'no_comparable' and c.excepcion_motivo = 'condiciones_inseguras'
              from public.hu18_comparativo_final(v_serv, v_todos) c where c.angulo = 'asientos'));
    r := r || jsonb_build_object('E52_comparativo_sin_base_inicial',
           (select count(*) = 2 and bool_and(c.resultado = 'sin_base_inicial' and c.foto_inicial_id is null)
              from public.hu18_comparativo_final(v_serv, v_todos) c where c.angulo in ('baul', 'habitaculo')));
    r := r || jsonb_build_object('E53_comparativo_una_fila_por_angulo',
           (select count(*) = 13 and count(distinct c.angulo) = 13 and bool_and(c.servicio_id = v_serv)
              from public.hu18_comparativo_final(v_serv, v_todos) c));

    -- ---- E55–E56 · servicio SIN inspección inicial (D17) -------------------------------------------------------------------------------------------
    if v_serv2 is null then
      r := r || jsonb_build_object('E55_sin_inicial_todo_sin_base', 'omitida: no hay un segundo servicio sin inspecciones');
      r := r || jsonb_build_object('E56_sin_inicial_solo_obligatorias', 'omitida: no hay un segundo servicio sin inspecciones');
    else
      insert into inspecciones (servicio_id, tipo) values (v_serv2, 'final') returning id into v_fin2;
      foreach v_ang in array pg_temp.obligatorios() loop
        perform pg_temp.tomar(v_fin2, v_ang, v_cond_u, true);
      end loop;
      r := r || jsonb_build_object('E56_sin_inicial_solo_obligatorias',
             pg_temp.codigo(format('select pg_temp.reg(%L, %L, %L, %L)', v_fin2, 'asientos', 'acceso_bloqueado', v_cond_u)) = 'H1803'
         and (pg_temp.cer(v_fin2, v_cond_u)) ->> 'cerrada' = 'true');
      r := r || jsonb_build_object('E55_sin_inicial_todo_sin_base',
             (select count(*) = 13 and bool_and(c.resultado = 'sin_base_inicial' and c.foto_inicial_id is null)
                from public.hu18_comparativo_final(v_serv2, v_todos) c));
    end if;

    -- ---- E60–E63 · D21: la anonimización de cuentas con una final cerrada -----------------------------------------------------------------------------------
    if not v_texto_ok then
      r := r || jsonb_build_object('E60_anonimizar_cuenta_con_final_cerrada', 'omitida: el tipo de las columnas de texto no permitió preparar la prueba');
      r := r || jsonb_build_object('E61_sentencias_de_anonimizacion_pasan', 'omitida: el tipo de las columnas de texto no permitió preparar la prueba');
      r := r || jsonb_build_object('E63a_texto_nuevo_bloqueado_en_final_cerrada', 'omitida: el tipo de las columnas de texto no permitió preparar la prueba');
      r := r || jsonb_build_object('E63b_texto_libre_en_inicial_cerrada', 'omitida: el tipo de las columnas de texto no permitió preparar la prueba');
    else
      -- E61: las dos sentencias de anonimizar_cuenta (HU15-D líneas 91 y 118), tal cual, sobre una final cerrada con texto.
      begin
        update inspecciones i set correcciones_cliente = null
          from servicios s where s.id = i.servicio_id and s.cliente_id = v_cli;
        update inspecciones i set observaciones_conductor = null
          from servicios s where s.id = i.servicio_id and s.conductor_id = v_cond;
        r := r || jsonb_build_object('E61_sentencias_de_anonimizacion_pasan',
               (select i.correcciones_cliente is null and i.observaciones_conductor is null and i.estado = 'cerrada'
                  from inspecciones i where i.id = v_fin)
           and (select count(*) = 4 from inspeccion_fotos f where f.inspeccion_id = v_fin and f.estado = 'confirmada' and f.angulo in ('frontal', 'trasera', 'capo', 'lateral_derecho')));
        raise exception 'revertir' using errcode = 'ES999';
      exception when others then
        get stacked diagnostics v_state = returned_sqlstate;
        if v_state <> 'ES999' then
          r := r || jsonb_build_object('E61_sentencias_de_anonimizacion_pasan', 'FALLO [' || v_state || ']: ' || left(sqlerrm, 80));
        end if;
      end;
      -- E63: texto NUEVO en la final cerrada se bloquea; en la INICIAL cerrada sigue libre (como hoy).
      -- E63a: la final ya tiene 'prueba' en las dos columnas (E20); un texto DISTINTO se rechaza con H1809. (Repetir el mismo texto pasaría: no cambia nada.)
      r := r || jsonb_build_object('E63a_texto_nuevo_bloqueado_en_final_cerrada',
             pg_temp.intentar(format('select pg_temp.poner_texto(%L, %L)', v_fin, 'otro texto'), null, 'postgres') like 'bloqueado [H1809]%');
      -- E63b: en la INICIAL cerrada el texto sigue libre (HU13 solo protege estado, cierre y versión).
      r := r || jsonb_build_object('E63b_texto_libre_en_inicial_cerrada',
             pg_temp.intentar(format('select pg_temp.poner_texto(%L)', v_ini), null, 'postgres') = 'PERMITIDO');
      -- E60: anonimizar_cuenta REAL de la cuenta del cliente cuyo servicio tiene la final cerrada (con texto en las dos columnas).
      -- Va en un bloque APARTE que siempre se revierte (centinela ES999): lo que haga no afecta a los casos siguientes. Si la cuenta no se
      -- puede dejar en «eliminando» o tiene bloqueos y la función no llega a anonimizar, dice «omitida» (no «ok»): en ese caso el paso de
      -- eliminación de cuenta del script de integración es OBLIGATORIO antes de ejecutar la migración C.
      begin
        -- La cuenta NO tiene fila en estado_cuenta hasta que se inicia la eliminación (la crea iniciar_eliminacion con INSERT … ON CONFLICT),
        -- así que un UPDATE sobre esa tabla no encuentra nada. Se usa la función real de HU33 (solo se LLAMA; no se modifica): marca
        -- «eliminando», crea la solicitud y devuelve su id, o un bloqueo / ESQUEMA_NO_LISTO.
        begin
          update servicios set estado = 'servicio_finalizado' where cliente_id = v_cli;      -- la sesión del SQL Editor no está sujeta al candado de HU09
          x := public.iniciar_eliminacion(v_cli_u, 'cliente', 'app');
          v_prep := (x ? 'solicitud_id');
          if v_prep then v_sol := (x ->> 'solicitud_id')::uuid; end if;
        exception when others then
          v_prep := false;
          x := jsonb_build_object('error', 'excepcion ' || sqlstate);
        end;
        if not v_prep then
          r := r || jsonb_build_object('E60_anonimizar_cuenta_con_final_cerrada',
                 'omitida: iniciar_eliminacion no dejó la cuenta en eliminando (' || left(coalesce(x::text, 'sin respuesta'), 60) || ')');
        else
          begin
            perform public.anonimizar_cuenta(v_cli_u, v_sol);
            r := r || jsonb_build_object('E60_anonimizar_cuenta_con_final_cerrada',
                   case when (select i.correcciones_cliente is null and i.estado = 'cerrada' from inspecciones i where i.id = v_fin)
                        then to_jsonb(true)
                        else to_jsonb('omitida: anonimizar_cuenta no llego a anonimizar (la cuenta tiene bloqueos o la solicitud no existe)'::text) end);
          exception when others then
            get stacked diagnostics v_state = returned_sqlstate, v_det = message_text;
            r := r || jsonb_build_object('E60_anonimizar_cuenta_con_final_cerrada', 'FALLO [' || v_state || ']: ' || left(v_det, 80));
          end;
        end if;
        raise exception 'revertir' using errcode = 'ES999';
      exception when others then
        get stacked diagnostics v_state = returned_sqlstate, v_det = message_text;
        if v_state <> 'ES999' then
          r := r || jsonb_build_object('E60_anonimizar_cuenta_con_final_cerrada', 'FALLO [' || v_state || ']: ' || left(v_det, 80));
        end if;
      end;
    end if;

    -- ---- E70–E72 · permisos ------------------------------------------------------------------------------------------------------------------------------------
    r := r || jsonb_build_object('E70_rls_lectura',
           pg_temp.intentar(format('select id from inspeccion_excepciones where inspeccion_id = %L', v_fin), v_cond_u, 'authenticated') = 'PERMITIDO'
       and pg_temp.intentar(format('select id from inspeccion_excepciones where inspeccion_id = %L', v_fin), v_otro_u, 'authenticated') = 'sin filas'
       and pg_temp.intentar(format('select id from inspeccion_excepciones where inspeccion_id = %L', v_fin), v_cli_u, 'authenticated') = 'sin filas'
       and pg_temp.intentar(format('select id from inspeccion_excepciones where inspeccion_id = %L', v_fin), null, 'anon') like 'bloqueado%'
       and (v_adm_u is null or pg_temp.intentar(format('select id from inspeccion_excepciones where inspeccion_id = %L', v_fin), v_adm_u, 'authenticated') = 'PERMITIDO'));
    r := r || jsonb_build_object('E71_la_app_no_escribe_ni_llama_funciones',
           pg_temp.intentar(format('insert into inspeccion_excepciones (inspeccion_id, angulo, motivo, creada_por) values (%L, %L, %L, %L)',
             v_fin, 'frontal', 'acceso_bloqueado', v_cond_u), v_cond_u, 'authenticated') like 'bloqueado%'
       and pg_temp.intentar(format('update inspeccion_excepciones set estado = %L where id = %L', 'retirada', v_exc_tab), v_cond_u, 'authenticated') like 'bloqueado%'
       and pg_temp.intentar(format('select public.hu18_registrar_excepcion(%L, %L, %L, %L, %L::text[], %L::text[], 3)',
             v_fin, 'frontal', 'acceso_bloqueado', v_cond_u, pg_temp.obligatorios(), pg_temp.opcionales()), v_cond_u, 'authenticated') like 'bloqueado%'
       and pg_temp.intentar(format('select public.hu18_cerrar_inspeccion_final(%L, %L, %L::text[], %L::text[], 1, 3)',
             v_fin, v_cond_u, pg_temp.obligatorios(), pg_temp.opcionales()), v_cond_u, 'authenticated') like 'bloqueado%'
       and pg_temp.intentar(format('select * from public.hu18_comparativo_final(%L, %L::text[])', v_serv, v_todos), v_cli_u, 'authenticated') like 'bloqueado%'
       and pg_temp.intentar(format('select * from public.hu18_comparativo_final(%L, %L::text[])', v_serv, v_todos), null, 'anon') like 'bloqueado%');
    r := r || jsonb_build_object('E72_privilegios_efectivos',
           not exists (
             select 1 from (values ('anon'), ('authenticated')) ro(rol)
               cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(priv)
              where has_table_privilege(ro.rol, 'public.inspeccion_excepciones', p.priv))
       and not has_table_privilege('anon', 'public.inspeccion_excepciones', 'SELECT')
       and has_table_privilege('authenticated', 'public.inspeccion_excepciones', 'SELECT')
       and not exists (
             select 1 from (values ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(priv)
              where has_table_privilege('service_role', 'public.inspeccion_excepciones', p.priv))
       and has_table_privilege('service_role', 'public.inspeccion_excepciones', 'SELECT')
       and has_table_privilege('service_role', 'public.inspeccion_excepciones', 'INSERT')
       and has_table_privilege('service_role', 'public.inspeccion_excepciones', 'UPDATE'));

    -- ---- E38 · cascada: borrar el servicio borra la final, sus fotos y sus excepciones --------------------------------------------------------------------------
    begin
      delete from servicios where id = v_serv;
      r := r || jsonb_build_object('E38_cascada_desde_servicio',
             not exists (select 1 from inspecciones where servicio_id = v_serv)
             and not exists (select 1 from inspeccion_fotos where inspeccion_id in (v_ini, v_fin))
             and not exists (select 1 from inspeccion_excepciones where inspeccion_id = v_fin));
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_det = message_text;
      r := r || jsonb_build_object('E38_cascada_desde_servicio',
        case when v_state like 'H18%' or v_state like 'H13%' then 'FALLO [' || v_state || ']: ' || left(v_det, 80)
             else 'omitida: lo impide algo ajeno a la HU18 [' || v_state || ']' end);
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

-- Criterio de la prueba: una LISTA EXPLÍCITA de claves esperadas. Una clave que falta (porque su bloque falló antes de anotarla) NO cuenta
-- como éxito: sale en «claves_faltantes» y deja ok = false. Cada clave debe valer true o empezar por «omitida:». E55, E56 y E60–E63
-- pueden salir «omitida: …» si faltan datos de prueba (un segundo servicio, una cuenta que se pueda anonimizar): en ese caso el paso de
-- eliminación de cuenta del script de integración es OBLIGATORIO antes de ejecutar la migración C (tasks.md T27/T38).
with e as (
  select array[
    'E01_final_unica_por_servicio',
    'E02_inicial_intacta',
    'E03_final_nace_en_curso',
    'E10_registrar_excepcion',
    'E10b_registrar_idempotente',
    'E11_motivo_fuera_de_lista',
    'E11b_check_de_motivo_en_la_tabla',
    'E12_angulo_no_exigido_sin_base',
    'E12c_listas_nulas_no_saltan_angulo_exigido',
    'E12b_opcional_con_base_si_se_exige',
    'E13_otra_excepcion_activa_en_el_angulo',
    'E14_angulo_con_toma_confirmada',
    'E15_tope_invalido',
    'E16_tope_de_excepciones',
    'E17_conteo_efectivo_toma_confirmada_libera_cupo',
    'E40_conductor_sin_final_cerrada_es425',
    'E41_admin_sin_motivo_es400',
    'E42_admin_con_motivo_pasa_y_queda_en_historial',
    'E43_conductor_con_final_cerrada_pasa',
    'E44_repetir_la_transicion_es_idempotente',
    'E45_matriz_intacta_86_filas_y_hash',
    'E46_conductor_otros_destinos_no_se_afecta',
    'E47_funcion_solo_service_role_y_con_es424_y_es425',
    'E24_cierre_tope_invalido',
    'E25_cierre_falla_con_mas_activas_que_el_tope',
    'E26_retirar_no_borra',
    'E26b_retirar_idempotente',
    'E26c_retirar_inexistente',
    'E26d_registrar_de_nuevo_tras_retirar',
    'E27_no_se_borra_ni_se_vacia',
    'E28_datos_fijos',
    'E54_comparativo_sin_final_cerrada_cero_filas',
    'E20_cierre_faltan_sin_efectos',
    'E21_cierre_ok',
    'E21b_excepcion_sustituida_queda_retirada',
    'E21c_pendientes_descartadas',
    'E21d_cierra_con_actor_hora_y_version',
    'E22_cierre_idempotente',
    'E30_fotos_cerradas_no_cambian',
    'E31_excepciones_tras_el_cierre',
    'E32_excepciones_cerradas_no_se_editan_ni_se_borran',
    'E34_cabecera_final_no_se_modifica',
    'E50_comparativo_comparable',
    'E51_comparativo_no_comparable',
    'E52_comparativo_sin_base_inicial',
    'E53_comparativo_una_fila_por_angulo',
    'E55_sin_inicial_todo_sin_base',
    'E56_sin_inicial_solo_obligatorias',
    'E60_anonimizar_cuenta_con_final_cerrada',
    'E61_sentencias_de_anonimizacion_pasan',
    'E63a_texto_nuevo_bloqueado_en_final_cerrada',
    'E63b_texto_libre_en_inicial_cerrada',
    'E70_rls_lectura',
    'E71_la_app_no_escribe_ni_llama_funciones',
    'E72_privilegios_efectivos',
    'E38_cascada_desde_servicio'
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
) as hu18_prueba_ejecutable from t_resultado t cross join e;

rollback;
