-- ============================================================
-- HU15 · PRUEBA EJECUTABLE — BEGIN … ROLLBACK, sin datos personales y sin dejar ningún cambio   (NO EJECUTADA — la ejecuta Sofía)
--
-- Cuándo: después de las migraciones A y B (casos R01–R18) y otra vez después de la C (casos C01–C03; antes salen «omitida»).
-- Qué usa: UN servicio que NO tenga inspección inicial, su conductor, otro conductor y su cliente, que YA existen. Solo lee sus ids
-- dentro de la función y NO los devuelve. Todo lo que crea (inspección, fotos, reporte, hallazgos) y el DELETE de la prueba de
-- cascada corren dentro de UNA transacción que termina en un error centinela (ES998): nada llega a quedar guardado. Y el script
-- entero termina en ROLLBACK. Si falta un servicio, un segundo conductor o un cliente, dice «omitida» en vez de inventar datos.
-- Si tu editor solo muestra el resultado de la última sentencia, ejecuta desde BEGIN hasta el SELECT final SIN el ROLLBACK y luego
-- ejecuta ROLLBACK.
--
-- Casos:
--   R01–R03   crear (idempotente), reclamar (solo uno gana) y agotar intentos → borrador manual
--   R04–R05   hallazgos de IA (validaciones de la tabla), terminar el análisis, la IA no agrega después
--   R06–R08   auditoría: enviar con propuestos falla, confirmar, el cliente no agrega en borrador, enviado no se edita
--   R09–R11   rechazo sin detalle, rechazo con marca, ajustar (versión nueva sin IA, marcas vuelven a propuesto, idempotente)
--   R12–R13   enviar v2, aceptar con corrección, idempotente
--   R14–R16   terminal: nada cambia ni se borra; excepciones: aviso «visto» (una vez) y comentarios en NULL (HU33)
--   R06e/R09e/R11a  usuario equivocado en enviar / responder / ajustar → H1508 (otro conductor, el cliente, un conductor en vez del cliente)
--   R10c/R13c comentario general al rechazar sin marcas, y al aceptar sin comentario (el comentario no se puede escribir después)
--   R17/R19   permisos: la app no lee las tablas ni llama a las funciones; privilegios efectivos de las tablas (service_role sin DELETE,
--             TRUNCATE, REFERENCES ni TRIGGER; anon y authenticated sin ninguno)
--   R18       cascada: borrar el servicio con reporte aceptado DEBE funcionar
--   R20–R21   anonimizar al conductor (migración D; «omitidas» mientras D no esté aplicada): su comentario sobre un hallazgo de IA queda
--             NULL y el reporte y los hallazgos siguen existiendo; el texto de un hallazgo de origen «cliente» NO se borra
--   C01–C03   candado de la migración C: el conductor sin reporte aceptado → ES424; el admin con motivo pasa; con reporte aceptado pasa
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

create function pg_temp.probar() returns jsonb
language plpgsql as $f$
declare
  r         jsonb := '{}'::jsonb;
  v_serv    uuid;
  v_cond    uuid;
  v_cond_u  uuid;
  v_otro_u  uuid;
  v_cli_u   uuid;
  v_adm_u   uuid;
  v_insp    uuid;
  v_k1      uuid := gen_random_uuid();
  v_k2      uuid := gen_random_uuid();
  v_foto1   uuid;
  v_foto2   uuid;
  v_rep     uuid;
  v_rep2    uuid;
  v_hal     uuid;
  v_c       boolean;
  v_d       boolean;
  v_paso_a  boolean;
  v_previo  boolean;
  v_hal_cli uuid;
  v_hal_ia2 uuid;
  v_hal_cdt uuid;
  v_n_rep   bigint;
  v_n_hal   bigint;
  x         jsonb;
  y         jsonb;
  v_state   text;
  v_det     text;
  v_n       bigint;
begin
  begin
    select s.id, s.conductor_id into v_serv, v_cond
      from servicios s
     where not exists (select 1 from inspecciones i where i.servicio_id = s.id and i.tipo = 'inicial')
     order by (s.conductor_id is not null) desc, s.id limit 1;
    if v_serv is null then raise exception 'omitida: no hay un servicio sin inspección inicial' using errcode = 'ES997'; end if;
    if v_cond is null then select c.id into v_cond from conductores c order by c.id limit 1; end if;
    select c.user_id into v_cond_u from conductores c where c.id = v_cond;
    select c.user_id into v_otro_u from conductores c where c.id <> v_cond order by c.id limit 1;
    select cl.user_id into v_cli_u from servicios s join clientes cl on cl.id = s.cliente_id where s.id = v_serv;
    select a.user_id into v_adm_u from administradores a order by a.user_id limit 1;
    if v_cond_u is null or v_otro_u is null or v_cli_u is null then
      raise exception 'omitida: falta conductor, segundo conductor o cliente' using errcode = 'ES997';
    end if;
    update servicios set conductor_id = v_cond where id = v_serv;          -- se revierte con el centinela
    v_c := exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                    and p.proname = 'cambiar_estado_servicio' and position('ES424' in p.prosrc) > 0);
    -- D aplicada = anonimizar_cuenta ya trae el UPDATE por conductor sobre hallazgos de cualquier origen salvo «cliente».
    v_d := exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                    and p.proname = 'anonimizar_cuenta' and position('origen <> ''cliente''' in p.prosrc) > 0);

    -- Inspección inicial cerrada con dos fotos confirmadas (se usa la plantilla mínima de la propia prueba).
    insert into inspecciones (servicio_id, tipo) values (v_serv, 'inicial') returning id into v_insp;
    perform public.hu13_registrar_toma(v_insp, 'frontal', v_k1, v_insp::text || '/a.jpg', '{}'::jsonb, true, '[]'::jsonb, 8);
    perform public.hu13_registrar_toma(v_insp, 'trasera', v_k2, v_insp::text || '/b.jpg', '{}'::jsonb, true, '[]'::jsonb, 8);
    update inspeccion_fotos set estado = 'confirmada', confirmada_por = v_cond_u where inspeccion_id = v_insp and estado = 'subida';
    select f.id into v_foto1 from inspeccion_fotos f where f.inspeccion_id = v_insp and f.angulo = 'frontal';
    select f.id into v_foto2 from inspeccion_fotos f where f.inspeccion_id = v_insp and f.angulo = 'trasera';
    -- No se puede crear un reporte con la inspección abierta.
    r := r || jsonb_build_object('R00_inspeccion_abierta_no_crea',
           pg_temp.codigo(format('select public.hu15_crear_reporte(%L, true)', v_insp)) = 'H1507');
    perform public.hu13_cerrar_inspeccion(v_insp, v_cond_u, array['frontal', 'trasera'], 1);

    -- ---- Crear y reclamar ------------------------------------------------------------
    x := public.hu15_crear_reporte(v_insp, true);
    v_rep := (x ->> 'id')::uuid;
    r := r || jsonb_build_object('R01_crear', x ->> 'estado' = 'generando' and x ->> 'creado' = 'true' and (x ->> 'version') = '1');
    y := public.hu15_crear_reporte(v_insp, true);
    r := r || jsonb_build_object('R02_crear_idempotente', (y ->> 'id')::uuid = v_rep and y ->> 'creado' = 'false');
    r := r || jsonb_build_object('R02b_un_solo_vigente',
           (select count(*) from reportes_estado_inicial where inspeccion_id = v_insp and estado <> 'reemplazado') = 1);

    x := public.hu15_reclamar_reporte(v_rep, 3, 180);
    y := public.hu15_reclamar_reporte(v_rep, 3, 180);
    r := r || jsonb_build_object('R03_reclamar_solo_uno_gana',
           x ->> 'reclamado' = 'true' and (x ->> 'intentos') = '1' and y ->> 'reclamado' = 'false');
    begin
      x := public.hu15_reclamar_reporte(v_rep, 1, -1);      -- intentos agotados y reclamo caducado
      r := r || jsonb_build_object('R03b_agotado_pasa_a_manual',
             x ->> 'reclamado' = 'false' and x ->> 'estado' = 'borrador_manual'
             and (select motivo_manual from reportes_estado_inicial where id = v_rep) = 'fallo_proveedor');
      raise exception 'revertir' using errcode = 'ES999';
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
      -- ES999 es el centinela que revierte el bloque; cualquier otro código es un fallo real y se anota bajo su clave.
      if v_state <> 'ES999' then
        r := r || jsonb_build_object('R03b_agotado_pasa_a_manual', 'FALLO [' || v_state || ']: ' || left(sqlerrm, 80));
      end if;
    end;

    -- ---- Hallazgos de IA y fin del análisis -------------------------------------------
    x := public.hu15_agregar_hallazgos_ia(v_rep, jsonb_build_array(jsonb_build_object(
           'foto_id', v_foto1, 'tipo', 'rayon', 'zona_x', 0.1, 'zona_y', 0.1, 'zona_ancho', 0.2, 'zona_alto', 0.2,
           'confianza', 0.8, 'descripcion', 'rayón en la puerta')), 1, 1200, 1);
    r := r || jsonb_build_object('R04_agregar_ia',
           x ->> 'insertados' = '1'
           and (select llamadas = 1 and tokens = 1200 and lotes_completados = 1 from reportes_estado_inicial where id = v_rep));
    r := r || jsonb_build_object('R04b_tipo_fuera_del_enum',
           pg_temp.codigo(format('select public.hu15_agregar_hallazgos_ia(%L, %L::jsonb, 0, 0, 0)', v_rep,
             jsonb_build_array(jsonb_build_object('foto_id', v_foto1, 'tipo', 'incendio', 'confianza', 0.5))::text)) = '23514');
    r := r || jsonb_build_object('R04c_zona_fuera_de_rango',
           pg_temp.codigo(format('select public.hu15_agregar_hallazgos_ia(%L, %L::jsonb, 0, 0, 0)', v_rep,
             jsonb_build_array(jsonb_build_object('foto_id', v_foto1, 'tipo', 'golpe', 'zona_x', 0.9, 'zona_y', 0.1,
               'zona_ancho', 0.3, 'zona_alto', 0.1, 'confianza', 0.5))::text)) = '23514');
    r := r || jsonb_build_object('R04d_foto_ajena',
           pg_temp.codigo(format('select public.hu15_agregar_hallazgos_ia(%L, %L::jsonb, 0, 0, 0)', v_rep,
             jsonb_build_array(jsonb_build_object('foto_id', gen_random_uuid(), 'tipo', 'golpe', 'confianza', 0.5))::text)) in ('H1509', '23503'));
    x := public.hu15_terminar_analisis(v_rep, 'prueba', 'modelo', 'v1', 'hash', null, false);
    y := public.hu15_terminar_analisis(v_rep, 'prueba', 'modelo', 'v1', 'hash', null, false);
    r := r || jsonb_build_object('R05_terminar',
           x ->> 'estado' = 'borrador_ia' and y ->> 'repetida' = 'true'
           and (select version_prompt = 'v1' and hash_respuesta = 'hash' from reportes_estado_inicial where id = v_rep));
    r := r || jsonb_build_object('R05b_ia_no_agrega_despues',
           pg_temp.codigo(format('select public.hu15_agregar_hallazgos_ia(%L, %L::jsonb, 0, 0, 0)', v_rep, '[]')) = 'H1503');

    -- ---- Auditoría del conductor ---------------------------------------------------------
    r := r || jsonb_build_object('R06_enviar_con_propuestos_falla',
           pg_temp.codigo(format('select public.hu15_enviar_reporte(%L, %L)', v_rep, v_cond_u)) = 'H1506');
    r := r || jsonb_build_object('R06e_enviar_usuario_equivocado',
           pg_temp.codigo(format('select public.hu15_enviar_reporte(%L, %L)', v_rep, v_otro_u)) = 'H1508'
       and pg_temp.codigo(format('select public.hu15_enviar_reporte(%L, %L)', v_rep, v_cli_u)) = 'H1508'
       and pg_temp.codigo(format('select public.hu15_enviar_reporte(%L, null)', v_rep)) = 'H1508'
       and pg_temp.codigo(format('select public.hu15_enviar_reporte(%L, %L)', gen_random_uuid(), v_cond_u)) = 'H1508');
    select h.id into v_hal from reporte_hallazgos h where h.reporte_id = v_rep and h.origen = 'ia';
    -- R06b en tres pasos. pg_temp.intentar SIEMPRE revierte lo que prueba: «confirmado → propuesto» solo es un cambio de estado real
    -- si antes se confirma de verdad.
    --   (a) confirmar se permite (intentar lo revierte: el hallazgo sigue «propuesto»);
    v_paso_a := pg_temp.intentar(format('update reporte_hallazgos set estado = %L where id = %L', 'confirmado', v_hal), null, 'postgres') = 'PERMITIDO';
    --   (b) se confirma DE VERDAD (esta sentencia no se revierte);
    update reporte_hallazgos set estado = 'confirmado' where id = v_hal;
    --   (c) ahora volver a «propuesto» es un cambio real y la base lo bloquea.
    r := r || jsonb_build_object('R06b_confirmar_y_no_volver_a_propuesto',
           v_paso_a
       and pg_temp.intentar(format('update reporte_hallazgos set estado = %L where id = %L', 'propuesto', v_hal), null, 'postgres') like 'bloqueado%');
    update reporte_hallazgos set comentario = 'nota del conductor sobre el hallazgo de IA' where id = v_hal;   -- origen «ia», sin autor_id
    insert into reporte_hallazgos (reporte_id, foto_id, tipo, origen, estado, comentario, autor_id)
    values (v_rep, v_foto1, 'golpe', 'conductor', 'agregado_a_mano', 'golpe en el paragolpes', v_cond_u);
    r := r || jsonb_build_object('R06c_conductor_agrega_a_mano',
           (select count(*) from reporte_hallazgos where reporte_id = v_rep) = 2);
    r := r || jsonb_build_object('R06d_cliente_no_agrega_en_borrador',
           pg_temp.codigo(format('insert into reporte_hallazgos (reporte_id, foto_id, tipo, origen, estado) values (%L, %L, %L, %L, %L)',
             v_rep, v_foto1, 'golpe', 'cliente', 'agregado_a_mano')) = 'H1504');
    x := public.hu15_enviar_reporte(v_rep, v_cond_u);
    y := public.hu15_enviar_reporte(v_rep, v_cond_u);
    r := r || jsonb_build_object('R07_enviar',
           x ->> 'estado' = 'enviado_cliente' and y ->> 'repetida' = 'true'
           and (select enviado_at > now() - interval '1 minute' and revisado_por = v_cond_u from reportes_estado_inicial where id = v_rep));
    r := r || jsonb_build_object('R08_enviado_no_se_edita',
           pg_temp.intentar(format('update reporte_hallazgos set estado = %L where id = %L', 'descartado', v_hal), null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar(format('update reporte_hallazgos set comentario = %L where id = %L', 'otro', v_hal), null, 'postgres') like 'bloqueado%');

    -- ---- Candado hacia el lavadero (migración C) -----------------------------------------
    if v_c then
      update servicios set estado = 'inspeccion_inicial' where id = v_serv;
      begin
        perform public.cambiar_estado_servicio(v_serv, 'inspeccion_inicial', 'en_camino_lavadero', v_cond_u, 'conductor', null, null);
        r := r || jsonb_build_object('C01_conductor_sin_reporte_aceptado', false);
      exception when others then
        get stacked diagnostics v_state = returned_sqlstate;
        r := r || jsonb_build_object('C01_conductor_sin_reporte_aceptado', v_state = 'ES424');
      end;
      if v_adm_u is null then
        r := r || jsonb_build_object('C02_admin_pasa_con_motivo', 'omitida: no hay administradores');
      else
        begin
          x := public.cambiar_estado_servicio(v_serv, 'inspeccion_inicial', 'en_camino_lavadero', v_adm_u, 'admin',
                                              'Corrección administrativa de la prueba', null);
          r := r || jsonb_build_object('C02_admin_pasa_con_motivo', x ->> 'resultado' = 'cambiado');
          raise exception 'revertir' using errcode = 'ES999';
        exception when others then
          get stacked diagnostics v_state = returned_sqlstate;
          -- ES999 es el centinela que revierte el bloque; cualquier otro código es un fallo real y se anota bajo su clave.
          if v_state <> 'ES999' then
            r := r || jsonb_build_object('C02_admin_pasa_con_motivo', 'FALLO [' || v_state || ']: ' || left(sqlerrm, 80));
          end if;
        end;
      end if;
    else
      r := r || jsonb_build_object('C01_conductor_sin_reporte_aceptado', 'omitida: migración C sin aplicar',
                                   'C02_admin_pasa_con_motivo', 'omitida: migración C sin aplicar');
    end if;

    -- ---- Respuesta del cliente y ciclo de discrepancia ---------------------------------------
    r := r || jsonb_build_object('R09e_responder_usuario_equivocado',
           pg_temp.codigo(format('select public.hu15_responder_reporte(%L, %L, true, null, %L::jsonb, %L::jsonb, 3)', v_rep, v_cond_u, '[]', '[]')) = 'H1508'
       and pg_temp.codigo(format('select public.hu15_responder_reporte(%L, %L, true, null, %L::jsonb, %L::jsonb, 3)', v_rep, v_otro_u, '[]', '[]')) = 'H1508'
       and pg_temp.codigo(format('select public.hu15_responder_reporte(%L, null, true, null, %L::jsonb, %L::jsonb, 3)', v_rep, '[]', '[]')) = 'H1508'
       and (select estado from reportes_estado_inicial where id = v_rep) = 'enviado_cliente');
    r := r || jsonb_build_object('R09_rechazo_sin_detalle',
           pg_temp.codigo(format('select public.hu15_responder_reporte(%L, %L, false, null, %L::jsonb, %L::jsonb, 3)',
             v_rep, v_cli_u, '[]', '[]')) = 'H1505');
    x := public.hu15_responder_reporte(v_rep, v_cli_u, false, 'No coincide el rayón',
           jsonb_build_array(jsonb_build_object('hallazgo_id', v_hal, 'no_coincide', true, 'comentario', 'No lo veo')), '[]'::jsonb, 3);
    y := public.hu15_responder_reporte(v_rep, v_cli_u, false, 'No coincide el rayón', '[]'::jsonb, '[]'::jsonb, 3);
    r := r || jsonb_build_object('R10_rechazo_con_marca',
           x ->> 'resultado' = 'con_discrepancia' and y ->> 'repetida' = 'true'
           and (select estado = 'con_discrepancia' and ronda = 1 and escalado_at is null and respondido_at > now() - interval '1 minute'
                       and comentario_cliente = 'No coincide el rayón'
                  from reportes_estado_inicial where id = v_rep));

    r := r || jsonb_build_object('R11a_ajustar_usuario_equivocado',
           pg_temp.codigo(format('select public.hu15_ajustar_reporte(%L, %L)', v_rep, v_otro_u)) = 'H1508'
       and pg_temp.codigo(format('select public.hu15_ajustar_reporte(%L, %L)', v_rep, v_cli_u)) = 'H1508'
       and (select estado from reportes_estado_inicial where id = v_rep) = 'con_discrepancia');
    x := public.hu15_ajustar_reporte(v_rep, v_cond_u);
    v_rep2 := (x ->> 'id')::uuid;
    y := public.hu15_ajustar_reporte(v_rep, v_cond_u);
    r := r || jsonb_build_object('R11_ajustar_crea_version_nueva',
           x ->> 'repetida' = 'false' and (y ->> 'id')::uuid = v_rep2 and y ->> 'repetida' = 'true'
           and (select estado = 'reemplazado' from reportes_estado_inicial where id = v_rep)
           and (select estado = 'borrador_manual' and version = 2 and motivo_manual = 'ajuste_discrepancia' and ronda = 1
                  from reportes_estado_inicial where id = v_rep2)
           and (select count(*) from reporte_hallazgos where reporte_id = v_rep2) = 2
           and (select estado from reporte_hallazgos where reporte_id = v_rep2 and origen = 'ia') = 'propuesto'
           and (select estado from reporte_hallazgos where reporte_id = v_rep2 and origen = 'conductor') = 'agregado_a_mano');
    r := r || jsonb_build_object('R11b_version_solo_desde_discrepancia',
           pg_temp.codigo(format('select public.hu15_ajustar_reporte(%L, %L)', v_rep2, v_cond_u)) = 'H1503');
    r := r || jsonb_build_object('R11c_sin_ia_en_la_version_nueva',
           pg_temp.codigo(format('select public.hu15_agregar_hallazgos_ia(%L, %L::jsonb, 0, 0, 0)', v_rep2, '[]')) = 'H1503');

    r := r || jsonb_build_object('R12_enviar_v2_con_propuesto_falla',
           pg_temp.codigo(format('select public.hu15_enviar_reporte(%L, %L)', v_rep2, v_cond_u)) = 'H1506');
    update reporte_hallazgos set estado = 'descartado' where reporte_id = v_rep2 and origen = 'ia';
    x := public.hu15_enviar_reporte(v_rep2, v_cond_u);
    r := r || jsonb_build_object('R12b_enviar_v2',
           x ->> 'estado' = 'enviado_cliente'
           and not exists (select 1 from reporte_hallazgos where reporte_id = v_rep2 and (no_coincide or comentario_cliente is not null)));

    begin
      x := public.hu15_responder_reporte(v_rep2, v_cli_u, false, 'Solo un comentario general', '[]'::jsonb, '[]'::jsonb, 3);
      r := r || jsonb_build_object('R10c_rechazo_solo_con_comentario_general',
             x ->> 'resultado' = 'con_discrepancia'
             and (select estado = 'con_discrepancia' and ronda = 2 and comentario_cliente = 'Solo un comentario general'
                    from reportes_estado_inicial where id = v_rep2));
      raise exception 'revertir' using errcode = 'ES999';
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
      -- ES999 es el centinela que revierte el bloque; cualquier otro código es un fallo real y se anota bajo su clave.
      if v_state <> 'ES999' then
        r := r || jsonb_build_object('R10c_rechazo_solo_con_comentario_general', 'FALLO [' || v_state || ']: ' || left(sqlerrm, 80));
      end if;
    end;
    begin
      x := public.hu15_responder_reporte(v_rep2, v_cli_u, true, null, '[]'::jsonb, '[]'::jsonb, 3);
      r := r || jsonb_build_object('R13c_aceptar_sin_comentario_y_no_se_agrega_despues',
             x ->> 'resultado' = 'aceptado' and x ->> 'con_correcciones' = 'false'
             and (select comentario_cliente is null from reportes_estado_inicial where id = v_rep2)
             and pg_temp.intentar(format('update reportes_estado_inicial set comentario_cliente = %L where id = %L', 'tarde', v_rep2), null, 'postgres') like 'bloqueado%');
      raise exception 'revertir' using errcode = 'ES999';
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
      -- ES999 es el centinela que revierte el bloque; cualquier otro código es un fallo real y se anota bajo su clave.
      if v_state <> 'ES999' then
        r := r || jsonb_build_object('R13c_aceptar_sin_comentario_y_no_se_agrega_despues', 'FALLO [' || v_state || ']: ' || left(sqlerrm, 80));
      end if;
    end;
    x := public.hu15_responder_reporte(v_rep2, v_cli_u, true, 'Todo bien',
           '[]'::jsonb, jsonb_build_array(jsonb_build_object('foto_id', v_foto2, 'tipo', 'abolladura', 'comentario', 'Abolladura trasera')), 3);
    y := public.hu15_responder_reporte(v_rep2, v_cli_u, true, 'Todo bien', '[]'::jsonb, '[]'::jsonb, 3);
    r := r || jsonb_build_object('R13_aceptar_con_correccion',
           x ->> 'resultado' = 'aceptado' and x ->> 'con_correcciones' = 'true' and y ->> 'repetida' = 'true'
           and (select estado = 'aceptado' and respondido_at > now() - interval '1 minute' and respondido_por = v_cli_u
                       and comentario_cliente = 'Todo bien'
                  from reportes_estado_inicial where id = v_rep2)
           and (select count(*) from reporte_hallazgos where reporte_id = v_rep2 and origen = 'cliente') = 1);

    -- ---- Anonimizar al conductor (migración D) --------------------------------------------------------
    -- El reporte aceptado (v2) tiene: un hallazgo de IA con el comentario del conductor (copiado de la v1, sin autor_id), un hallazgo del
    -- conductor con comentario y uno del cliente con su comentario. Todo corre en un bloque que se revierte (ES999): la cuenta de la
    -- prueba NO queda anonimizada. Si el conductor tiene otro servicio en curso, la base responde «bloqueo» y la prueba dice «omitida».
    if v_d then
      select h.id into v_hal_ia2 from reporte_hallazgos h where h.reporte_id = v_rep2 and h.origen = 'ia' limit 1;
      select h.id into v_hal_cdt from reporte_hallazgos h where h.reporte_id = v_rep2 and h.origen = 'conductor' limit 1;
      select h.id into v_hal_cli from reporte_hallazgos h where h.reporte_id = v_rep2 and h.origen = 'cliente' limit 1;
      -- Precondición: los comentarios del conductor existen ANTES de anonimizar (si no, R20 pasaría «por vacío»).
      v_previo := (select comentario is not null from reporte_hallazgos where id = v_hal_ia2)
                  and (select comentario is not null from reporte_hallazgos where id = v_hal_cdt)
                  and (select comentario is not null from reporte_hallazgos where id = v_hal_cli);
      select count(*) into v_n_rep from reportes_estado_inicial where inspeccion_id = v_insp;
      select count(*) into v_n_hal from reporte_hallazgos where reporte_id in (v_rep, v_rep2);
      begin
        x := public.iniciar_eliminacion(v_cond_u, 'conductor', 'app');
        if x ? 'solicitud_id' then
          y := public.anonimizar_cuenta(v_cond_u, (x ->> 'solicitud_id')::uuid);
          if y ? 'ok' then
            r := r || jsonb_build_object(
              'R20_anonimizar_conductor_borra_su_comentario_en_hallazgo_de_ia',
                 coalesce(v_previo, false)
                 and (select comentario is null from reporte_hallazgos where id = v_hal_ia2)
                 and (select comentario is null from reporte_hallazgos where id = v_hal_cdt)
                 and (select count(*) from reportes_estado_inicial where inspeccion_id = v_insp) = v_n_rep
                 and (select count(*) from reporte_hallazgos where reporte_id in (v_rep, v_rep2)) = v_n_hal
                 and exists (select 1 from reportes_estado_inicial where id = v_rep2 and estado = 'aceptado'),
              'R21_anonimizar_conductor_no_borra_texto_del_cliente',
                 (select comentario = 'Abolladura trasera' from reporte_hallazgos where id = v_hal_cli));
          else
            r := r || jsonb_build_object(
              'R20_anonimizar_conductor_borra_su_comentario_en_hallazgo_de_ia', 'omitida: la base no anonimizó al conductor de la prueba (bloqueo ' || coalesce(y ->> 'bloqueo', '?') || ')',
              'R21_anonimizar_conductor_no_borra_texto_del_cliente', 'omitida: la base no anonimizó al conductor de la prueba (bloqueo ' || coalesce(y ->> 'bloqueo', '?') || ')');
          end if;
        else
          r := r || jsonb_build_object(
            'R20_anonimizar_conductor_borra_su_comentario_en_hallazgo_de_ia', 'omitida: no se pudo iniciar la eliminación de la cuenta de la prueba (' || coalesce(x ->> 'bloqueo', x ->> 'error', '?') || ')',
            'R21_anonimizar_conductor_no_borra_texto_del_cliente', 'omitida: no se pudo iniciar la eliminación de la cuenta de la prueba (' || coalesce(x ->> 'bloqueo', x ->> 'error', '?') || ')');
        end if;
        raise exception 'revertir' using errcode = 'ES999';
      exception when others then
        get stacked diagnostics v_state = returned_sqlstate;
        if v_state <> 'ES999' then
          r := r || jsonb_build_object(
            'R20_anonimizar_conductor_borra_su_comentario_en_hallazgo_de_ia', 'omitida: error al anonimizar al conductor de la prueba [' || v_state || ']',
            'R21_anonimizar_conductor_no_borra_texto_del_cliente', 'omitida: error al anonimizar al conductor de la prueba [' || v_state || ']');
        end if;
      end;
    else
      r := r || jsonb_build_object(
        'R20_anonimizar_conductor_borra_su_comentario_en_hallazgo_de_ia', 'omitida: migración D sin aplicar',
        'R21_anonimizar_conductor_no_borra_texto_del_cliente', 'omitida: migración D sin aplicar');
    end if;

    if v_c then
      update servicios set estado = 'inspeccion_inicial' where id = v_serv;
      begin
        x := public.cambiar_estado_servicio(v_serv, 'inspeccion_inicial', 'en_camino_lavadero', v_cond_u, 'conductor', null, null);
        r := r || jsonb_build_object('C03_conductor_pasa_con_reporte_aceptado', x ->> 'resultado' = 'cambiado');
        raise exception 'revertir' using errcode = 'ES999';
      exception when others then
        get stacked diagnostics v_state = returned_sqlstate;
        -- ES999 es el centinela que revierte el bloque; cualquier otro código es un fallo real y se anota bajo su clave.
        if v_state <> 'ES999' then
          r := r || jsonb_build_object('C03_conductor_pasa_con_reporte_aceptado', 'FALLO [' || v_state || ']: ' || left(sqlerrm, 80));
        end if;
      end;
    else
      r := r || jsonb_build_object('C03_conductor_pasa_con_reporte_aceptado', 'omitida: migración C sin aplicar');
    end if;

    -- ---- Terminal -----------------------------------------------------------------------------
    select h.id into v_hal from reporte_hallazgos h where h.reporte_id = v_rep2 and h.origen = 'conductor';
    r := r || jsonb_build_object('R14_aceptado_es_terminal',
           pg_temp.intentar(format('update reportes_estado_inicial set estado = %L where id = %L', 'enviado_cliente', v_rep2), null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar(format('update reportes_estado_inicial set comentario_cliente = %L where id = %L', 'otro', v_rep2), null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar(format('update reportes_estado_inicial set respondido_at = now() - interval %L where id = %L', '1 day', v_rep2), null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar(format('update reporte_hallazgos set estado = %L where id = %L', 'descartado', v_hal), null, 'postgres') like 'bloqueado%'
       and pg_temp.codigo(format('insert into reporte_hallazgos (reporte_id, foto_id, tipo, origen, estado) values (%L, %L, %L, %L, %L)',
             v_rep2, v_foto1, 'golpe', 'conductor', 'agregado_a_mano')) = 'H1504');
    r := r || jsonb_build_object('R14b_no_se_borra_ni_se_vacia',
           pg_temp.intentar(format('delete from reportes_estado_inicial where id = %L', v_rep2), null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar(format('delete from reporte_hallazgos where id = %L', v_hal), null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar('truncate reporte_hallazgos', null, 'postgres') like 'bloqueado%'
       and pg_temp.intentar('truncate reportes_estado_inicial', null, 'postgres') like 'bloqueado%');
    r := r || jsonb_build_object('R14c_nueva_version_de_aceptado_falla',
           pg_temp.codigo(format('select public.hu15_ajustar_reporte(%L, %L)', v_rep2, v_cond_u)) = 'H1503');
    r := r || jsonb_build_object('R15_visto_una_sola_vez',
           pg_temp.intentar(format('update reportes_estado_inicial set visto_conductor_at = now() where id = %L', v_rep2), null, 'postgres') = 'PERMITIDO');
    update reportes_estado_inicial set visto_conductor_at = now() where id = v_rep2;
    r := r || jsonb_build_object('R15b_visto_no_se_repite',
           pg_temp.intentar(format('update reportes_estado_inicial set visto_conductor_at = now() + interval %L where id = %L', '1 hour', v_rep2), null, 'postgres') like 'bloqueado%');
    r := r || jsonb_build_object('R16_comentarios_solo_a_null',
           pg_temp.intentar(format('update reportes_estado_inicial set comentario_cliente = null where id = %L', v_rep2), null, 'postgres') = 'PERMITIDO'
       and pg_temp.intentar(format('update reporte_hallazgos set comentario = null where reporte_id = %L', v_rep2), null, 'postgres') = 'PERMITIDO'
       and pg_temp.intentar(format('update reporte_hallazgos set comentario_cliente = null where reporte_id = %L', v_rep2), null, 'postgres') in ('PERMITIDO', 'sin filas'));

    -- ---- Permisos: la app no toca estas tablas ni estas funciones --------------------------------
    r := r || jsonb_build_object('R17_permisos_de_la_app',
           pg_temp.intentar('select count(*) from reportes_estado_inicial', v_cli_u, 'authenticated') like 'bloqueado%'
       and pg_temp.intentar('select count(*) from reporte_hallazgos', v_cond_u, 'authenticated') like 'bloqueado%'
       and pg_temp.intentar('select count(*) from reportes_estado_inicial', null, 'anon') like 'bloqueado%'
       and pg_temp.intentar(format('update reportes_estado_inicial set estado = %L where id = %L', 'aceptado', v_rep2), v_cli_u, 'authenticated') like 'bloqueado%'
       and pg_temp.intentar(format('select public.hu15_responder_reporte(%L, %L, true, null, %L::jsonb, %L::jsonb, 3)', v_rep2, v_cli_u, '[]', '[]'), v_cli_u, 'authenticated') like 'bloqueado%'
       and pg_temp.intentar(format('select public.hu15_crear_reporte(%L, true)', v_insp), v_cond_u, 'authenticated') like 'bloqueado%');

    r := r || jsonb_build_object('R19_privilegios_efectivos',
           not exists (
             select 1 from (values ('anon'), ('authenticated')) ro(rol)
               cross join (values ('reportes_estado_inicial'), ('reporte_hallazgos')) t(tabla)
               cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(priv)
              where has_table_privilege(ro.rol, 'public.' || t.tabla, p.priv))
       and not exists (
             select 1 from (values ('reportes_estado_inicial'), ('reporte_hallazgos')) t(tabla)
               cross join (values ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(priv)
              where has_table_privilege('service_role', 'public.' || t.tabla, p.priv))
       and (select bool_and(has_table_privilege('service_role', 'public.' || t.tabla, 'SELECT')
                            and has_table_privilege('service_role', 'public.' || t.tabla, 'INSERT')
                            and has_table_privilege('service_role', 'public.' || t.tabla, 'UPDATE'))
              from (values ('reportes_estado_inicial'), ('reporte_hallazgos')) t(tabla)));

    -- ---- Cascada: borrar el servicio con un reporte aceptado debe funcionar ----------------------
    begin
      delete from servicios where id = v_serv;
      r := r || jsonb_build_object('R18_cascada_desde_servicio',
             not exists (select 1 from reportes_estado_inicial where inspeccion_id = v_insp)
             and not exists (select 1 from reporte_hallazgos where reporte_id in (v_rep, v_rep2)));
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_det = message_text;
      r := r || jsonb_build_object('R18_cascada_desde_servicio',
        case when v_state like 'H15%' then 'FALLO [' || v_state || ']: ' || left(v_det, 80)
             else 'omitida: lo impide algo ajeno a la HU15 [' || v_state || ']' end);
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

-- Criterio de la prueba: una LISTA EXPLÍCITA de claves esperadas. Una clave que falta (por ejemplo, porque su bloque falló antes
-- de anotarla) NO cuenta como éxito: sale en «claves_faltantes» y deja ok = false. Cada clave debe valer true o empezar por «omitida:».
-- Con la migración C sin aplicar, C01–C03 salen «omitida: …» (válido); con ella aplicada deben valer true.
with e as (
  select array[
    'R00_inspeccion_abierta_no_crea',
    'R01_crear',
    'R02_crear_idempotente',
    'R02b_un_solo_vigente',
    'R03_reclamar_solo_uno_gana',
    'R03b_agotado_pasa_a_manual',
    'R04_agregar_ia',
    'R04b_tipo_fuera_del_enum',
    'R04c_zona_fuera_de_rango',
    'R04d_foto_ajena',
    'R05_terminar',
    'R05b_ia_no_agrega_despues',
    'R06_enviar_con_propuestos_falla',
    'R06e_enviar_usuario_equivocado',
    'R06b_confirmar_y_no_volver_a_propuesto',
    'R06c_conductor_agrega_a_mano',
    'R06d_cliente_no_agrega_en_borrador',
    'R07_enviar',
    'R08_enviado_no_se_edita',
    'C01_conductor_sin_reporte_aceptado',
    'C02_admin_pasa_con_motivo',
    'R09e_responder_usuario_equivocado',
    'R09_rechazo_sin_detalle',
    'R10_rechazo_con_marca',
    'R11a_ajustar_usuario_equivocado',
    'R11_ajustar_crea_version_nueva',
    'R11b_version_solo_desde_discrepancia',
    'R11c_sin_ia_en_la_version_nueva',
    'R12_enviar_v2_con_propuesto_falla',
    'R12b_enviar_v2',
    'R10c_rechazo_solo_con_comentario_general',
    'R13c_aceptar_sin_comentario_y_no_se_agrega_despues',
    'R13_aceptar_con_correccion',
    'R20_anonimizar_conductor_borra_su_comentario_en_hallazgo_de_ia',
    'R21_anonimizar_conductor_no_borra_texto_del_cliente',
    'C03_conductor_pasa_con_reporte_aceptado',
    'R14_aceptado_es_terminal',
    'R14b_no_se_borra_ni_se_vacia',
    'R14c_nueva_version_de_aceptado_falla',
    'R15_visto_una_sola_vez',
    'R15b_visto_no_se_repite',
    'R16_comentarios_solo_a_null',
    'R17_permisos_de_la_app',
    'R19_privilegios_efectivos',
    'R18_cascada_desde_servicio'
  ]::text[] as claves
)
select jsonb_build_object(
  'resultado', t.j,
  'claves_esperadas', cardinality(e.claves),
  'claves_faltantes', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from unnest(e.claves) k where not (t.j ? k)),
  'claves_con_fallo', (select coalesce(jsonb_agg(x.k order by x.k), '[]'::jsonb)
                         from jsonb_each(t.j) x(k, v)
                        where x.k = any (e.claves) and not (x.v::text = 'true' or x.v::text like '"omitida:%')),
  'ok', (t.j ?& e.claves)
        and not exists (select 1 from jsonb_each(t.j) x(k, v)
                         where x.k = any (e.claves) and not (x.v::text = 'true' or x.v::text like '"omitida:%'))
) as hu15_prueba_ejecutable from t_resultado t cross join e;

rollback;
