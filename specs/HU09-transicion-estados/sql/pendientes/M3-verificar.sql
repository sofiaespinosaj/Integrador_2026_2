-- ============================================================
-- HU09 · M3 (y M2) · VERIFICACIÓN EJECUTABLE — BEGIN … ROLLBACK, sin datos personales y sin dejar cambios
--
-- Qué hace: usa UN servicio `solicitado` sin conductor, UN admin y UN conductor verificado que ya existen (solo lee sus ids
-- dentro de la función; NO los devuelve) y simula:
--   A-D  usuarios de la app (rol authenticated con su JWT simulado) intentando cambiar estado y conductor_id → deben FALLAR.
--   E    el admin cancelando por cancelar_servicio (SECURITY DEFINER) → debe FUNCIONAR (el candado no la afecta).
--   F    la app llamando a cambiar_estado_servicio → debe FALLAR (permission denied).
--   G    el motor (rol service_role): asignar, repetir (idempotente, sin fila nueva), avanzar como conductor, saltar (rechazado),
--        corrección del admin con motivo, finalizar como «sistema» con actor NULO (fila con rol sistema y actor nulo),
--        y rechazos: conductor o admin sin actor, y admin que no existe en administradores.
--   H    altas (INSERT) de usuarios de la app —admin y cliente— con estado distinto de solicitado o con conductor_id → deben FALLAR
--        (H5 es un control: un alta normal del admin; puede fallar por otras restricciones de la tabla y eso NO es un error del candado).
--   md5  del cuerpo de proteger_campos_servicio, para comparar antes y después (ver abajo).
-- Cada intento corre en un subbloque que SIEMPRE se revierte (se lanza un error centinela), y todo el script termina en
-- ROLLBACK: nada queda guardado. Si no hay servicio solicitado, admin o conductor apto, dice «omitida» en vez de inventar.
-- ANTES de ejecutar la migración 3 los casos A-D salen «PERMITIDO» (es justo lo que el candado corrige): sirve de contraste.
-- Si tu editor solo muestra el resultado de la última sentencia, ejecuta desde BEGIN hasta el SELECT SIN el ROLLBACK
-- (todo ya se revirtió dentro de las funciones; el ROLLBACK solo suelta las funciones temporales) y luego ejecuta ROLLBACK.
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
      return case when n = 0 then 'sin filas afectadas' else 'PERMITIDO' end;
    end if;
    return 'bloqueado [' || v_state || ']: ' || left(v_msg, 90);
  end;
end $f$;

create function pg_temp.probar_motor(p_admin uuid, p_cond uuid, p_cond_user uuid, p_serv uuid) returns jsonb
language plpgsql as $f$
declare
  r       jsonb := '{}'::jsonb;
  x       jsonb;
  antes   int;
  despues int;
  v_state text;
  v_det   text;
  v_msg   text;
begin
  begin
    set local role service_role;
    x := public.cambiar_estado_servicio(p_serv, 'solicitado', 'conductor_asignado', p_admin, 'admin', null, p_cond);
    r := r || jsonb_build_object('G1_asignar', x ->> 'resultado');
    select count(*) into antes from historial_estados where servicio_id = p_serv;
    x := public.cambiar_estado_servicio(p_serv, 'solicitado', 'conductor_asignado', p_admin, 'admin', null, p_cond);
    select count(*) into despues from historial_estados where servicio_id = p_serv;
    r := r || jsonb_build_object('G2_repetir', x ->> 'resultado', 'G2_filas_nuevas_al_repetir', despues - antes);
    r := r || jsonb_build_object('G3_fila_con_actor_y_rol',
           exists (select 1 from historial_estados h
                    where h.servicio_id = p_serv and h.estado = 'conductor_asignado' and h.actor = p_admin and h.rol = 'admin'));
    x := public.cambiar_estado_servicio(p_serv, 'conductor_asignado', 'en_camino_recogida', p_cond_user, 'conductor');
    r := r || jsonb_build_object('G4_conductor_avanza', x ->> 'resultado');
    begin
      perform public.cambiar_estado_servicio(p_serv, 'en_camino_recogida', 'lavado_en_proceso', p_cond_user, 'conductor');
      r := r || jsonb_build_object('G5_conductor_salta', 'PERMITIDO');
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
      r := r || jsonb_build_object('G5_conductor_salta', 'rechazado [' || v_state || ']');
    end;
    -- G6: corrección del admin (en_camino_recogida → vehiculo_entregado) con motivo
    x := public.cambiar_estado_servicio(p_serv, 'en_camino_recogida', 'vehiculo_entregado', p_admin, 'admin',
                                        'Corrección de prueba del motor (se revierte)');
    r := r || jsonb_build_object('G6_admin_corrige_con_motivo', x ->> 'resultado');
    -- G7: finalizar como «sistema», sin actor
    x := public.cambiar_estado_servicio(p_serv, 'vehiculo_entregado', 'servicio_finalizado', null, 'sistema');
    r := r || jsonb_build_object(
      'G7_sistema_finaliza_sin_actor', x ->> 'resultado',
      'G7_fila_con_rol_sistema_y_actor_nulo',
        exists (select 1 from historial_estados h
                 where h.servicio_id = p_serv and h.estado = 'servicio_finalizado' and h.rol = 'sistema' and h.actor is null));
    -- G8–G10: rechazos
    begin
      perform public.cambiar_estado_servicio(p_serv, 'servicio_finalizado', 'servicio_finalizado', null, 'conductor');
      r := r || jsonb_build_object('G8_conductor_sin_actor', 'PERMITIDO');
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
      r := r || jsonb_build_object('G8_conductor_sin_actor', 'rechazado [' || v_state || ']');
    end;
    begin
      perform public.cambiar_estado_servicio(p_serv, 'servicio_finalizado', 'servicio_finalizado', null, 'admin');
      r := r || jsonb_build_object('G9_admin_sin_actor', 'PERMITIDO');
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
      r := r || jsonb_build_object('G9_admin_sin_actor', 'rechazado [' || v_state || ']');
    end;
    begin
      perform public.cambiar_estado_servicio(p_serv, 'servicio_finalizado', 'servicio_finalizado', gen_random_uuid(), 'admin');
      r := r || jsonb_build_object('G10_admin_que_no_existe', 'PERMITIDO');
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate;
      r := r || jsonb_build_object('G10_admin_que_no_existe', 'rechazado [' || v_state || ']');
    end;
    raise exception 'resultado' using errcode = 'ES998', detail = r::text;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_det = pg_exception_detail;
    if v_state = 'ES998' then return v_det::jsonb; end if;
    get stacked diagnostics v_msg = message_text;
    return jsonb_build_object('error_inesperado', v_state || ': ' || left(v_msg, 120));
  end;
end $f$;

create function pg_temp.probar_hu09() returns jsonb
language plpgsql as $f$
declare
  r           jsonb;
  v_admin     uuid;
  v_cond      uuid;
  v_cond_user uuid;
  v_serv      uuid;
  v_cli_user  uuid;
  v_alta      text := $q$insert into servicios (cliente_id, vehiculo_id, tipo_lavado_id, fecha_hora_recogida, direccion_recogida,
      latitud_recogida, longitud_recogida, direccion_entrega, latitud_entrega, longitud_entrega, estado, conductor_id)
    select cliente_id, vehiculo_id, tipo_lavado_id, fecha_hora_recogida, direccion_recogida, latitud_recogida,
      longitud_recogida, direccion_entrega, latitud_entrega, longitud_entrega, %L::estado_servicio, %L::uuid
      from servicios where id = %L$q$;
begin
  select a.user_id into v_admin from administradores a limit 1;
  select c.id, c.user_id into v_cond, v_cond_user
    from conductores c
   where c.estado_verificacion::text = 'verificado'
     and coalesce(c.estado_disponibilidad::text, '') <> 'inactivo'
     and not exists (select 1 from estado_cuenta e where e.user_id = c.user_id and e.estado <> 'activa')
   limit 1;
  select s.id into v_serv from servicios s where s.estado = 'solicitado' and s.conductor_id is null limit 1;

  r := jsonb_build_object('hay_admin', v_admin is not null, 'hay_conductor_apto', v_cond is not null,
                          'hay_servicio_solicitado_sin_conductor', v_serv is not null);
  if v_serv is null then
    return r || jsonb_build_object('resultado', 'omitida: no hay un servicio solicitado sin conductor');
  end if;

  if v_admin is not null then
    r := r || jsonb_build_object(
      'A_admin_cambia_estado_directo',
        pg_temp.intentar(format('update servicios set estado = %L where id = %L', 'conductor_asignado', v_serv), v_admin, 'authenticated'),
      'E_admin_cancela_con_cancelar_servicio',
        pg_temp.intentar(format('select public.cancelar_servicio(%L)', v_serv), v_admin, 'authenticated'));
  end if;
  if v_admin is not null and v_cond is not null then
    r := r || jsonb_build_object(
      'B_admin_cambia_conductor_directo',
        pg_temp.intentar(format('update servicios set conductor_id = %L where id = %L', v_cond, v_serv), v_admin, 'authenticated'),
      'F_app_llama_al_motor',
        pg_temp.intentar(format('select public.cambiar_estado_servicio(%L, %L, %L, %L, %L, null, %L)',
                                v_serv, 'solicitado', 'conductor_asignado', v_admin, 'admin', v_cond), v_admin, 'authenticated'));
  end if;
  if v_cond_user is not null then
    r := r || jsonb_build_object(
      'C_conductor_se_asigna_solo_y_cambia_estado',
        pg_temp.intentar(format('update servicios set conductor_id = %L, estado = %L where id = %L', v_cond, 'conductor_asignado', v_serv),
                         v_cond_user, 'authenticated'),
      'D_conductor_solo_se_asigna',
        pg_temp.intentar(format('update servicios set conductor_id = %L where id = %L', v_cond, v_serv), v_cond_user, 'authenticated'));
  end if;
  -- H: altas. Cliente dueño del servicio de muestra (solo su user_id, que no se devuelve).
  select c.user_id into v_cli_user from servicios s join clientes c on c.id = s.cliente_id where s.id = v_serv;
  if v_admin is not null then
    r := r || jsonb_build_object(
      'H1_admin_alta_con_estado_distinto',
        pg_temp.intentar(format(v_alta, 'conductor_asignado', null, v_serv), v_admin, 'authenticated'),
      'H5_control_admin_alta_normal',
        pg_temp.intentar(format(v_alta, 'solicitado', null, v_serv), v_admin, 'authenticated'));
    if v_cond is not null then
      r := r || jsonb_build_object('H2_admin_alta_con_conductor',
        pg_temp.intentar(format(v_alta, 'solicitado', v_cond, v_serv), v_admin, 'authenticated'));
    end if;
  end if;
  if v_cli_user is not null then
    r := r || jsonb_build_object(
      'H3_cliente_alta_con_estado_distinto',
        pg_temp.intentar(format(v_alta, 'conductor_asignado', null, v_serv), v_cli_user, 'authenticated'));
    if v_cond is not null then
      r := r || jsonb_build_object('H4_cliente_alta_con_conductor',
        pg_temp.intentar(format(v_alta, 'solicitado', v_cond, v_serv), v_cli_user, 'authenticated'));
    end if;
  end if;
  if v_admin is not null and v_cond is not null then
    r := r || pg_temp.probar_motor(v_admin, v_cond, v_cond_user, v_serv);
  else
    r := r || jsonb_build_object('G_motor', 'omitida: falta un admin o un conductor verificado y activo');
  end if;
  return r;
end $f$;

select jsonb_build_object(
  'es_usuario_app_es_invoker',
    (select not p.prosecdef from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'es_usuario_app'),
  'proteger_campos_servicio_es_invoker',
    (select not p.prosecdef from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'proteger_campos_servicio'),
  'proteger_ya_tiene_el_candado',
    (select p.prosrc like '%el estado y el conductor los cambia el sistema%'
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'proteger_campos_servicio'),
  -- Comparar la definición: el md5 del cuerpo debe ser el «antes» ANTES de ejecutar M3 y el «después» DESPUÉS.
  --   antes  d9bb23c507dbe5e5783f2630c928eec1 (la definición de la consulta 1 del 2026-10-07)
  --   después 2caa074a6ec7817238cc5c8691b6939e
  'md5_proteger_campos_servicio',
    (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'proteger_campos_servicio'),
  'md5_proteger_alta_servicio',
    (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'proteger_alta_servicio'),
  'md5_esperado_despues_de_M3', jsonb_build_object('proteger_campos_servicio', '2caa074a6ec7817238cc5c8691b6939e',
                                                    'proteger_alta_servicio', 'e9ab6ec6435807b1fcfdee0f3ce969de'),
  'trigger_de_alta_activo',
    exists (select 1 from pg_trigger where tgname = 'servicios_proteger_alta' and tgenabled = 'O'),
  'esperado_tras_M3', 'A, B, C, D, F y H1–H4 = bloqueado · E = PERMITIDO · G1 = cambiado · G2 = idempotente con 0 filas nuevas · G3 = true · G4 = cambiado · G5 = rechazado [ES422] · G6 = cambiado · G7 = cambiado y fila con rol sistema y actor nulo = true · G8–G10 = rechazado [ES400]',
  'pruebas', pg_temp.probar_hu09()
) as verificacion_m3;

rollback;
