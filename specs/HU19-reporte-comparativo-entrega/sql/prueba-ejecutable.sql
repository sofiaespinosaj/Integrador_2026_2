-- ============================================================
-- HU19 · PRUEBA EJECUTABLE (bloque 19-A) — BEGIN … ROLLBACK, sin datos personales y sin dejar ningún cambio   (NO EJECUTADA — la ejecuta Sofía)
--
-- Cuándo: después de las migraciones A, B y B2 de HU19 (la C, de anonimización, tiene su propia comprobación en C-verificar.sql y en la integración).
-- Qué usa: UN servicio SIN ninguna inspección (y, si existe, un SEGUNDO servicio sin inspección para E06/E07), su conductor, otro conductor y su cliente,
-- que YA existen. Solo lee sus ids dentro de la función y NO los devuelve. Todo lo que crea (inspecciones inicial y final, fotos, excepciones, el reporte
-- inicial aceptado y el reporte comparativo) corre dentro de UNA transacción que termina en un error centinela (ES998): nada llega a quedar guardado. Y el
-- script entero termina en ROLLBACK. Si falta un servicio, un segundo conductor o un cliente, dice «omitida» en vez de inventar datos.
-- Si tu editor solo muestra el resultado de la última sentencia, ejecuta desde BEGIN hasta el SELECT final SIN el ROLLBACK y luego ejecuta ROLLBACK.
--
-- Casos (la lista exacta está al final, en `claves`):
--   E01–E05  creación: servicio pendiente de reporte; idempotente; instantánea por ángulo (comparable / no comparable con motivo / sin base inicial);
--            reporte inicial aceptado enlazado
--   E06–E07  sin final cerrada ⇒ «sin comparación» (sin error, sin crear); servicio fuera de en_camino_regreso; IA apagada ⇒ borrador_manual / ia_apagada
--   E08      candados de la tabla (sin DELETE ni TRUNCATE, identidad inmutable, transiciones, columnas por estado)
--   E09–E14  análisis: reclamo con vencimiento; registrar ángulo (idempotente); valor de la IA inmutable; ángulo no comparable rechazado; análisis parcial;
--            terminar idempotente; porcentaje crudo de la IA
--   E15–E21  auditoría: confirmar enlazando un preexistente; corregir; enlace inválido (H1909); usuario ajeno como inexistente (H1908); descartar y reabrir;
--            agregar a mano; marcar ángulos
--   E22–E26  confirmar: con pendientes ⇒ H1905; porcentaje y cobertura; tabla de casos del porcentaje (la misma de domain/porcentaje.spec.ts); idempotente;
--            todo inmutable después de confirmar
--   E27      anonimización: poner en NULL los textos libres pasa en un reporte confirmado; escribir texto nuevo, no
--   E28–E29  lecturas para el backend; permisos (RLS sin políticas, sin DELETE/TRUNCATE, EXECUTE solo service_role)
--   E30      CASCADA: borrar el servicio con reporte inicial aceptado + hallazgo enlazado + reporte comparativo borra todo SIN error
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
  v_todos    text[];
  a          jsonb;
  a2         jsonb;
  x          jsonb;
  y          jsonb;
  v_rep      uuid;
  v_rep2     uuid;
  v_hall     uuid;
  v_ini      uuid;
  v_fin      uuid;
  v_rep_ini  uuid;
  d_rayon    uuid;
  d_golpe    uuid;
  d_lat      uuid;
  d_ld       uuid;
  d_mano     uuid;
  v_n        bigint;
  v_b        boolean;
  v_state    text;
  v_det      text;
  v_msg      text;
  v_ctx      text;
  v_clave    text := 'preparación';
  v_cli2_u   uuid;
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
    if v_cond_u is null or v_otro_u is null or v_cli_u is null then
      raise exception 'omitida: falta conductor, segundo conductor o cliente' using errcode = 'ES997';
    end if;

    select cl.user_id into v_cli2_u from servicios s join clientes cl on cl.id = s.cliente_id where s.id = v_serv2;
    v_clave := 'armar el servicio principal';
    a := pg_temp.armar(v_serv, v_cond, v_cond_u, v_cli_u);
    v_ini := (a ->> 'ini')::uuid;  v_fin := (a ->> 'fin')::uuid;  v_rep_ini := (a ->> 'rep_ini')::uuid;  v_hall := (a ->> 'hallazgo')::uuid;

    -- ---- E01–E05 · creación -------------------------------------------------------------------------------------
    v_clave := 'E01–E05';
    r := r || jsonb_build_object('E01_servicio_pendiente_de_reporte',
           (select count(*) from public.hu19_pendientes_de_creacion(1000) p where p.servicio_id = v_serv and p.cliente_id = v_cli) = 1);

    x := public.hu19_crear_reporte(v_serv, v_todos, true);
    v_rep := (x ->> 'id')::uuid;
    r := r || jsonb_build_object('E02_crear_reporte',
           (x ->> 'creado')::boolean and x ->> 'estado' = 'generando' and not (x ->> 'sin_comparacion')::boolean
           and (select c.generado_por = 'ia' and c.motivo_manual is null and c.estado = 'generando' and c.inspeccion_final_id = v_fin and c.inspeccion_inicial_id = v_ini
                  from reportes_comparativos c where c.id = v_rep));

    y := public.hu19_crear_reporte(v_serv, v_todos, true);
    r := r || jsonb_build_object('E03_crear_idempotente',
           not (y ->> 'creado')::boolean and (y ->> 'id')::uuid = v_rep
           and (select count(*) from reportes_comparativos where servicio_id = v_serv) = 1
           and (select count(*) from public.hu19_pendientes_de_creacion(1000) p where p.servicio_id = v_serv) = 0);

    r := r || jsonb_build_object('E04_instantanea_por_angulo',
           (select count(*) from comparativo_angulos where reporte_id = v_rep) = 13
           and (select count(*) from comparativo_angulos where reporte_id = v_rep and resultado = 'comparable' and foto_inicial_id is not null and foto_final_id is not null and estado_ia = 'pendiente') = 9
           and (select count(*) from comparativo_angulos where reporte_id = v_rep and resultado = 'no_comparable' and estado_ia = 'no_aplica') = 2
           and (select excepcion_motivo from comparativo_angulos where reporte_id = v_rep and angulo = 'tablero') = 'acceso_bloqueado'
           and (select excepcion_motivo from comparativo_angulos where reporte_id = v_rep and angulo = 'rueda_trasera_derecha') = 'iluminacion_insuficiente'
           and (select count(*) from comparativo_angulos where reporte_id = v_rep and resultado = 'sin_base_inicial' and foto_inicial_id is null and angulo in ('baul', 'habitaculo')) = 2
           and (select bool_and(marca = 'pendiente') from comparativo_angulos where reporte_id = v_rep));

    r := r || jsonb_build_object('E05_reporte_inicial_aceptado_enlazado',
           (select c.reporte_inicial_id = v_rep_ini and not c.sin_base_preexistentes from reportes_comparativos c where c.id = v_rep)
           and (select ri.estado = 'aceptado' from reportes_estado_inicial ri where ri.id = v_rep_ini));

    -- ---- E06–E07 · sin comparación; IA apagada (necesitan un segundo servicio) ----------------------------------------------------
    v_clave := 'E06–E07';
    if v_serv2 is null or v_cli2_u is null then
      r := r || jsonb_build_object('E06_sin_comparacion_sin_final', 'omitida: no hay un segundo servicio sin inspecciones (con cliente)',
                                   'E07_ia_apagada_nace_manual', 'omitida: no hay un segundo servicio sin inspecciones (con cliente)');
    else
      update servicios set conductor_id = v_cond, estado = 'lavado_terminado' where id = v_serv2;
      v_n := (select count(*) from reportes_comparativos);
      y := null;
      r := r || jsonb_build_object('E06a_fuera_de_en_camino_regreso',
             pg_temp.codigo(format('select public.hu19_crear_reporte(%L, %L::text[], true)', v_serv2, v_todos)) = 'H1907');
      update servicios set estado = 'en_camino_regreso' where id = v_serv2;
      y := public.hu19_crear_reporte(v_serv2, v_todos, true);
      r := r || jsonb_build_object('E06_sin_comparacion_sin_final',
             (y ->> 'sin_comparacion')::boolean and not (y ->> 'creado')::boolean and y -> 'id' = 'null'::jsonb
             and (select count(*) from reportes_comparativos) = v_n
             and (select count(*) from reportes_comparativos where servicio_id = v_serv2) = 0);

      v_clave := 'armar el segundo servicio';
      a2 := pg_temp.armar(v_serv2, v_cond, v_cond_u, v_cli2_u);
      y := public.hu19_crear_reporte(v_serv2, v_todos, false);
      v_rep2 := (y ->> 'id')::uuid;
      r := r || jsonb_build_object('E07_ia_apagada_nace_manual',
             (y ->> 'creado')::boolean and y ->> 'estado' = 'borrador_manual'
             and (select c.generado_por = 'manual' and c.motivo_manual = 'ia_apagada' and c.porcentaje_ia is null from reportes_comparativos c where c.id = v_rep2)
             and (select bool_and(estado_ia = 'no_aplica') from comparativo_angulos where reporte_id = v_rep2));
    end if;
    r := r || jsonb_build_object('E06a_fuera_de_en_camino_regreso', coalesce(r -> 'E06a_fuera_de_en_camino_regreso', to_jsonb('omitida: no hay un segundo servicio sin inspecciones (con cliente)'::text)));

    -- ---- E08 · candados de la tabla -------------------------------------------------------------------------------------------
    v_clave := 'E08';
    r := r || jsonb_build_object('E08_candados_de_la_tabla',
           pg_temp.codigo(format('delete from reportes_comparativos where id = %L', v_rep)) = 'H1902'
           and pg_temp.codigo('truncate table comparativo_diferencias') = 'H1902'
           and pg_temp.codigo(format('update reportes_comparativos set servicio_id = %L where id = %L', gen_random_uuid(), v_rep)) = 'H1901'
           and pg_temp.codigo(format('update reportes_comparativos set inspeccion_final_id = %L where id = %L', v_ini, v_rep)) = 'H1901'
           and pg_temp.codigo(format('update reportes_comparativos set estado = %L where id = %L', 'confirmado_conductor', v_rep)) = 'H1903'
           and pg_temp.codigo(format('update reportes_comparativos set comentario_cliente = %L where id = %L', 'x', v_rep)) = 'H1903'
           and pg_temp.codigo(format('update comparativo_angulos set resultado = %L where reporte_id = %L and angulo = %L', 'no_comparable', v_rep, 'frontal')) = 'H1904'
           and pg_temp.codigo(format('delete from comparativo_angulos where reporte_id = %L and angulo = %L', v_rep, 'frontal')) = 'H1902'
           and pg_temp.codigo(format('update comparativo_angulos set marca = %L, marcado_por = %L where reporte_id = %L and angulo = %L', 'igual', v_cond_u, v_rep, 'frontal')) = 'H1904');

    -- ---- E09–E14 · análisis ---------------------------------------------------------------------------------------------------
    v_clave := 'E09–E14';
    x := public.hu19_reclamar_reporte(v_rep, 3, 300);
    y := public.hu19_reclamar_reporte(v_rep, 3, 300);
    r := r || jsonb_build_object('E09_reclamo_con_vencimiento',
           (x ->> 'reclamado')::boolean and (x ->> 'intentos')::int = 1 and not (y ->> 'reclamado')::boolean and y ->> 'estado' = 'generando'
           and (select intentos = 1 from reportes_comparativos where id = v_rep));

    x := public.hu19_registrar_angulo(v_rep, 'frontal',
           '[{"tipo":"rayon","confianza":0.8,"descripcion":"Rayón en la puerta"},{"tipo":"golpe","confianza":0.3,"descripcion":"Posible golpe leve"}]'::jsonb, 1, 3000, 'h1');
    y := public.hu19_registrar_angulo(v_rep, 'frontal', '[{"tipo":"rayon","confianza":0.9,"descripcion":"otra"}]'::jsonb, 1, 3000, 'h1');
    perform public.hu19_registrar_angulo(v_rep, 'capo', '[]'::jsonb, 1, 2000, 'h2');
    perform public.hu19_registrar_angulo(v_rep, 'lateral_izquierdo', '[{"tipo":"alteracion_pintura","confianza":0.6,"descripcion":"Cambio de brillo"}]'::jsonb, 1, 2500, 'h3');
    -- Una diferencia de IA en OTRO ángulo que el conductor luego descarta: el porcentaje crudo (IA) y el final (auditado) deben DIFERIR.
    perform public.hu19_registrar_angulo(v_rep, 'lateral_derecho', '[{"tipo":"rayon","confianza":0.5,"descripcion":"Marca leve"}]'::jsonb, 1, 1500, 'h4');
    r := r || jsonb_build_object('E10_registrar_angulo_idempotente',
           (x ->> 'diferencias')::int = 2 and not (x ->> 'repetido')::boolean and (y ->> 'repetido')::boolean
           and (select count(*) from comparativo_diferencias where reporte_id = v_rep and origen = 'ia' and estado = 'propuesta') = 4
           and (select llamadas = 4 and tokens = 9000 from reportes_comparativos where id = v_rep)
           and (select a.llamadas = 1 and a.tokens = 3000 and a.hash_respuesta = 'h1' and a.estado_ia = 'analizado' from comparativo_angulos a where a.reporte_id = v_rep and a.angulo = 'frontal'));

    select d.id into d_rayon from comparativo_diferencias d where d.reporte_id = v_rep and d.tipo_ia = 'rayon' and d.confianza = 0.8;
    select d.id into d_ld from comparativo_diferencias d where d.reporte_id = v_rep and d.tipo_ia = 'rayon' and d.confianza = 0.5;
    select d.id into d_golpe from comparativo_diferencias d where d.reporte_id = v_rep and d.tipo_ia = 'golpe';
    select d.id into d_lat from comparativo_diferencias d where d.reporte_id = v_rep and d.tipo_ia = 'alteracion_pintura';

    r := r || jsonb_build_object('E11_valor_de_la_ia_inmutable',
           pg_temp.codigo(format('update comparativo_diferencias set tipo_ia = %L where id = %L', 'golpe', d_rayon)) = 'H1901'
           and pg_temp.codigo(format('update comparativo_diferencias set confianza = 0.99 where id = %L', d_rayon)) = 'H1901'
           and pg_temp.codigo(format('update comparativo_diferencias set descripcion_ia = %L where id = %L', 'otra', d_rayon)) = 'H1901'
           and pg_temp.codigo(format('delete from comparativo_diferencias where id = %L', d_rayon)) = 'H1902'
           and pg_temp.codigo(format('update comparativo_diferencias set estado = %L, tipo_final = %L, categoria = %L, corregido_por = %L where id = %L', 'confirmada', 'rayon', 'dano_nuevo', v_cond_u, d_rayon)) = 'H1904');

    r := r || jsonb_build_object('E12_angulo_no_comparable_rechazado',
           pg_temp.codigo(format('select public.hu19_registrar_angulo(%L, %L, %L::jsonb, 1, 1, %L)', v_rep, 'baul', '[]', 'h')) = 'H1909'
           and pg_temp.codigo(format('select public.hu19_registrar_angulo(%L, %L, %L::jsonb, 1, 1, %L)', v_rep, 'tablero', '[]', 'h')) = 'H1909'
           and pg_temp.codigo(format('select public.hu19_fallar_angulo(%L, %L, 1, 1)', v_rep, 'tablero')) = 'H1909');

    perform public.hu19_fallar_angulo(v_rep, 'trasera', 1, 1000);
    perform public.hu19_sumar_consumo(v_rep, 1, 500);
    x := public.hu19_terminar_analisis(v_rep, 'proveedor.simulado', 'modelo-x', 'comparativo-v1', null);
    r := r || jsonb_build_object('E13_terminar_analisis_parcial_y_porcentaje_crudo',
           x ->> 'estado' = 'borrador_ia' and (x ->> 'analisis_parcial')::boolean
           and (select c.estado = 'borrador_ia' and c.analisis_parcial and c.generado_por = 'ia' and c.porcentaje_ia = 66.7
                       and c.proveedor = 'proveedor.simulado' and c.modelo = 'modelo-x' and c.version_prompt = 'comparativo-v1' and c.llamadas = 6 and c.tokens = 10500
                  from reportes_comparativos c where c.id = v_rep)
           and (select count(*) from comparativo_angulos where reporte_id = v_rep and resultado = 'comparable' and estado_ia = 'fallido') = 5
           and (select count(*) from comparativo_angulos where reporte_id = v_rep and resultado = 'comparable' and estado_ia = 'analizado') = 4);

    y := public.hu19_terminar_analisis(v_rep, 'otro', 'otro', 'otro', null);
    r := r || jsonb_build_object('E14_terminar_idempotente',
           (y ->> 'repetida')::boolean and y ->> 'estado' = 'borrador_ia'
           and (select proveedor = 'proveedor.simulado' from reportes_comparativos where id = v_rep)
           and pg_temp.codigo(format('select public.hu19_registrar_angulo(%L, %L, %L::jsonb, 1, 1, %L)', v_rep, 'trasera', '[]', 'h')) = 'H1903');

    -- ---- E15–E21 · auditoría del conductor -------------------------------------------------------------------------------------
    v_clave := 'E15–E21';
    x := public.hu19_auditar_diferencia(d_rayon, v_cond_u, 'confirmar', null, v_hall, 'es el mismo rayón del reporte inicial');
    r := r || jsonb_build_object('E15_confirmar_enlazando_un_preexistente',
           x ->> 'estado' = 'confirmada' and x ->> 'categoria' = 'preexistente' and x ->> 'marca' = 'con_diferencias'
           and (select d.tipo_ia = 'rayon' and d.confianza = 0.8 and d.tipo_final = 'rayon' and d.hallazgo_inicial_id = v_hall and d.categoria = 'preexistente'
                       and d.corregido_por = v_cond_u and d.corregido_at is not null and d.comentario_conductor = 'es el mismo rayón del reporte inicial'
                  from comparativo_diferencias d where d.id = d_rayon)
           and (select marca = 'con_diferencias' and marcado_por = v_cond_u and marcado_at is not null from comparativo_angulos where reporte_id = v_rep and angulo = 'frontal'));

    x := public.hu19_auditar_diferencia(d_golpe, v_cond_u, 'corregir', 'alteracion_pintura', null, null);
    r := r || jsonb_build_object('E16_corregir_conserva_lo_que_dijo_la_ia',
           x ->> 'estado' = 'corregida' and x ->> 'categoria' = 'alteracion_pintura'
           and (select d.tipo_ia = 'golpe' and d.confianza = 0.3 and d.descripcion_ia = 'Posible golpe leve' and d.tipo_final = 'alteracion_pintura'
                       and d.hallazgo_inicial_id is null and d.corregido_por = v_cond_u
                  from comparativo_diferencias d where d.id = d_golpe));

    r := r || jsonb_build_object('E17_enlace_invalido',
           pg_temp.codigo(format('select public.hu19_auditar_diferencia(%L, %L, %L, null, %L, null)', d_lat, v_cond_u, 'confirmar', v_hall)) = 'H1909'
           and pg_temp.codigo(format('select public.hu19_auditar_diferencia(%L, %L, %L, null, %L, null)', d_lat, v_cond_u, 'confirmar', gen_random_uuid())) = 'H1909'
           and pg_temp.codigo(format('select public.hu19_agregar_diferencia(%L, %L, %L, %L, %L, null)', v_rep, 'capo', v_cond_u, 'rayon', v_hall)) = 'H1909'
           and (select estado = 'propuesta' from comparativo_diferencias where id = d_lat));

    r := r || jsonb_build_object('E18_usuario_ajeno_como_inexistente',
           pg_temp.codigo(format('select public.hu19_auditar_diferencia(%L, %L, %L, null, null, null)', d_lat, v_otro_u, 'descartar')) = 'H1908'
           and pg_temp.codigo(format('select public.hu19_auditar_diferencia(%L, %L, %L, null, null, null)', d_lat, v_cli_u, 'descartar')) = 'H1908'
           and pg_temp.codigo(format('select public.hu19_auditar_diferencia(%L, null, %L, null, null, null)', d_lat, 'descartar')) = 'H1908'
           and pg_temp.codigo(format('select public.hu19_agregar_diferencia(%L, %L, %L, %L, null, null)', v_rep, 'capo', v_otro_u, 'rayon')) = 'H1908'
           and pg_temp.codigo(format('select public.hu19_marcar_angulo(%L, %L, %L, %L)', v_rep, 'trasera', v_cli_u, 'igual')) = 'H1908'
           and pg_temp.codigo(format('select public.hu19_confirmar_reporte(%L, %L)', v_rep, v_otro_u)) = 'H1908'
           and pg_temp.codigo(format('select public.hu19_auditar_diferencia(%L, %L, %L, null, null, null)', gen_random_uuid(), v_cond_u, 'descartar')) = 'H1908');

    x := public.hu19_auditar_diferencia(d_lat, v_cond_u, 'descartar', null, null, null);
    y := public.hu19_auditar_diferencia(d_lat, v_cond_u, 'reabrir', null, null, null);
    a2 := public.hu19_auditar_diferencia(d_lat, v_cond_u, 'descartar', null, null, null);
    r := r || jsonb_build_object('E19_descartar_y_reabrir',
           x ->> 'estado' = 'descartada' and x -> 'categoria' = 'null'::jsonb and y ->> 'estado' = 'propuesta' and a2 ->> 'estado' = 'descartada'
           and (select d.tipo_ia = 'alteracion_pintura' and d.tipo_final is null and d.categoria is null from comparativo_diferencias d where d.id = d_lat)
           and (select marca = 'pendiente' and marcado_at is null from comparativo_angulos where reporte_id = v_rep and angulo = 'lateral_izquierdo'));

    x := public.hu19_agregar_diferencia(v_rep, 'capo', v_cond_u, 'rayon', null, 'nuevo en el capó');
    d_mano := (x ->> 'id')::uuid;
    r := r || jsonb_build_object('E20_agregar_a_mano',
           x ->> 'categoria' = 'dano_nuevo'
           and (select d.origen = 'conductor' and d.estado = 'agregada_a_mano' and d.tipo_final = 'rayon' and d.tipo_ia is null and d.confianza is null
                       and d.autor_id = v_cond_u and d.corregido_at is not null
                  from comparativo_diferencias d where d.id = d_mano)
           and (select marca = 'con_diferencias' from comparativo_angulos where reporte_id = v_rep and angulo = 'capo')
           and pg_temp.codigo(format('select public.hu19_agregar_diferencia(%L, %L, %L, %L, null, null)', v_rep, 'tablero', v_cond_u, 'rayon')) = 'H1909'
           and pg_temp.codigo(format('select public.hu19_agregar_diferencia(%L, %L, %L, %L, null, null)', v_rep, 'baul', v_cond_u, 'rayon')) = 'H1909'
           and pg_temp.codigo(format('select public.hu19_agregar_diferencia(%L, %L, %L, %L, null, null)', v_rep, 'capo', v_cond_u, 'intacto')) = 'H1904');

    x := public.hu19_marcar_angulo(v_rep, 'trasera', v_cond_u, 'igual');
    y := public.hu19_marcar_angulo(v_rep, 'trasera', v_cond_u, 'igual');
    v_b := x ->> 'marca' = 'igual' and (y ->> 'repetida')::boolean
           and (select marca = 'igual' and marcado_por = v_cond_u and marcado_at is not null from comparativo_angulos where reporte_id = v_rep and angulo = 'trasera')
           and pg_temp.codigo(format('select public.hu19_marcar_angulo(%L, %L, %L, %L)', v_rep, 'frontal', v_cond_u, 'igual')) = 'H1904'
           and pg_temp.codigo(format('select public.hu19_marcar_angulo(%L, %L, %L, %L)', v_rep, 'frontal', v_cond_u, 'pendiente')) = 'H1904'
           and pg_temp.codigo(format('select public.hu19_marcar_angulo(%L, %L, %L, %L)', v_rep, 'trasera', v_cond_u, 'con_diferencias')) = 'H1904'
           and pg_temp.codigo(format('select public.hu19_marcar_angulo(%L, %L, %L, %L)', v_rep, 'baul', v_cond_u, 'igual')) = 'H1909';
    -- Deshacer la marca va en una sentencia aparte: una función que escribe no es visible para las subconsultas de su propia sentencia.
    x := public.hu19_marcar_angulo(v_rep, 'trasera', v_cond_u, 'pendiente');
    r := r || jsonb_build_object('E21_marcar_angulos',
           v_b and x ->> 'marca' = 'pendiente'
           and (select marca = 'pendiente' and marcado_por is null and marcado_at is null from comparativo_angulos where reporte_id = v_rep and angulo = 'trasera'));

    -- ---- E22–E26 · confirmar -------------------------------------------------------------------------------------------------
    v_clave := 'E22–E26';
    y := public.hu19_auditar_diferencia(d_lat, v_cond_u, 'reabrir', null, null, null);
    v_det := pg_temp.codigo_y_hint(format('select public.hu19_confirmar_reporte(%L, %L)', v_rep, v_cond_u));
    r := r || jsonb_build_object('E22_confirmar_con_pendientes',
           v_det like 'H1905|%' and v_det like '%angulos_sin_marca%' and v_det like '%"propuestas": 2%'
           and (select estado = 'borrador_ia' and confirmado_at is null from reportes_comparativos where id = v_rep));
    perform public.hu19_auditar_diferencia(d_lat, v_cond_u, 'descartar', null, null, null);
    perform public.hu19_auditar_diferencia(d_ld, v_cond_u, 'descartar', null, null, null);

    x := public.hu19_marcar_angulos_sin_diferencias(v_rep, v_cond_u);
    y := public.hu19_confirmar_reporte(v_rep, v_cond_u);
    r := r || jsonb_build_object('E23_confirmar_porcentaje_y_cobertura',
           (x ->> 'marcados')::int = 7 and y ->> 'estado' = 'confirmado_conductor' and not (y ->> 'repetida')::boolean
           and (y ->> 'exigidos')::int = 11 and (y ->> 'comparables')::int = 9 and (y ->> 'con_cambios')::int = 2
           and (select c.estado = 'confirmado_conductor' and c.confirmado_por = v_cond_u and c.confirmado_at is not null and c.porcentaje_final = 77.8
                       and c.angulos_exigidos = 11 and c.angulos_comparables = 9 and c.angulos_con_cambios = 2
                       and c.porcentaje_ia = 66.7 and c.porcentaje_ia <> c.porcentaje_final
                  from reportes_comparativos c where c.id = v_rep));

    -- La función de la BASE (hu19_porcentaje, la que usan confirmar y terminar_analisis) contra la MISMA tabla de casos de domain/porcentaje.spec.ts:
    -- (comparables, ángulos con cambios, porcentaje esperado). Esa prueba lee la lista de abajo: si cambia aquí, falla allá hasta que se igualen.
    r := r || jsonb_build_object('E24_porcentaje_tabla_de_casos',
           (select bool_and(coalesce(public.hu19_porcentaje(t.c, t.n), -1) = coalesce(t.esperado, -1))
              from (values
                    -- CASOS-PORCENTAJE (inicio)
                    (10, 1, 90.0),
                    (0, 0, null),
                    (4, 0, 100.0),
                    (2, 2, 0.0),
                    (4, 1, 75.0),
                    (2, 0, 100.0),
                    (3, 1, 66.7),
                    (16, 15, 6.3)
                    -- CASOS-PORCENTAJE (fin)
                   ) t(c, n, esperado))
           and public.hu19_porcentaje(2, 3) is null and public.hu19_porcentaje(2, -1) is null and public.hu19_porcentaje(null, 1) is null);

    y := public.hu19_confirmar_reporte(v_rep, v_cond_u);
    r := r || jsonb_build_object('E25_confirmar_idempotente',
           (y ->> 'repetida')::boolean and y ->> 'estado' = 'confirmado_conductor' and (y ->> 'porcentaje')::numeric = 77.8);

    r := r || jsonb_build_object('E26_todo_inmutable_tras_confirmar',
           pg_temp.codigo(format('select public.hu19_auditar_diferencia(%L, %L, %L, null, null, null)', d_rayon, v_cond_u, 'descartar')) = 'H1903'
           and pg_temp.codigo(format('select public.hu19_agregar_diferencia(%L, %L, %L, %L, null, null)', v_rep, 'capo', v_cond_u, 'rayon')) = 'H1903'
           and pg_temp.codigo(format('select public.hu19_marcar_angulo(%L, %L, %L, %L)', v_rep, 'trasera', v_cond_u, 'pendiente')) = 'H1903'
           and pg_temp.codigo(format('select public.hu19_marcar_angulos_sin_diferencias(%L, %L)', v_rep, v_cond_u)) = 'H1903'
           and pg_temp.codigo(format('update comparativo_diferencias set estado = %L, corregido_por = %L where id = %L', 'descartada', v_cond_u, d_rayon)) = 'H1904'
           and pg_temp.codigo(format('update comparativo_angulos set marca = %L where reporte_id = %L and angulo = %L', 'pendiente', v_rep, 'capo')) = 'H1904'
           and pg_temp.codigo(format('update reportes_comparativos set porcentaje_final = 100 where id = %L', v_rep)) = 'H1903'
           and pg_temp.codigo(format('update reportes_comparativos set comentario_cliente = %L where id = %L', 'x', v_rep)) = 'H1903'
           and pg_temp.codigo(format('update comparativo_diferencias set tipo_final = %L where id = %L', 'golpe', d_rayon)) = 'H1904');

    -- ---- E27 · anonimización: solo se puede poner en NULL un texto libre, aun con el reporte confirmado -------------------------------------------------------
    v_clave := 'E27';
    r := r || jsonb_build_object('E27_anonimizacion_de_textos',
           (select count(*) from comparativo_diferencias where reporte_id = v_rep and comentario_conductor is not null) = 2
           and pg_temp.codigo(format('update comparativo_diferencias set comentario_conductor = %L where reporte_id = %L', 'texto nuevo', v_rep)) = 'H1904'
           and pg_temp.codigo(format('update comparativo_diferencias set comentario_conductor = null where reporte_id = %L', v_rep)) = 'OK'
           and pg_temp.codigo(format('update reportes_comparativos set comentario_cliente = null where id = %L', v_rep)) = 'OK'
           and pg_temp.codigo(format('update comparativo_diferencias set comentario_conductor = null, tipo_final = %L where id = %L', 'golpe', d_rayon)) = 'H1904');
    update comparativo_diferencias set comentario_conductor = null where reporte_id = v_rep;
    r := r || jsonb_build_object('E27b_textos_en_null_y_el_resto_se_conserva',
           (select count(*) from comparativo_diferencias where reporte_id = v_rep and comentario_conductor is not null) = 0
           and (select count(*) from comparativo_diferencias where reporte_id = v_rep) = 5
           and (select tipo_ia = 'rayon' and tipo_final = 'rayon' and categoria = 'preexistente' from comparativo_diferencias where id = d_rayon));

    -- ---- E28–E29 · lecturas y permisos -----------------------------------------------------------------------------------------
    v_clave := 'E28–E29';
    r := r || jsonb_build_object('E28_lecturas_para_el_backend',
           (select count(*) from public.hu19_sugerir_preexistentes(v_rep)) = 1
           and (select s.angulo = 'frontal' and s.hallazgo_id = v_hall and s.tipo = 'rayon' and not s.no_coincide from public.hu19_sugerir_preexistentes(v_rep) s)
           and (select count(*) from public.hu19_pares_reporte(v_rep)) = 9
           and (select bool_and(p.ruta_inicial is not null and p.ruta_final is not null and p.foto_inicial_id is not null and p.foto_final_id is not null) from public.hu19_pares_reporte(v_rep) p)
           and (select count(*) from public.hu19_pares_reporte(v_rep) p where p.angulo in ('tablero', 'rueda_trasera_derecha', 'baul', 'habitaculo')) = 0);

    r := r || jsonb_build_object('E29_permisos',
           (select bool_and(c.relrowsecurity) from pg_class c where c.oid in ('public.reportes_comparativos'::regclass, 'public.comparativo_angulos'::regclass, 'public.comparativo_diferencias'::regclass))
           and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename in ('reportes_comparativos', 'comparativo_angulos', 'comparativo_diferencias'))
           and not exists (
                 select 1 from (values ('anon'), ('authenticated')) ro(rol)
                   cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(priv)
                   cross join (values ('public.reportes_comparativos'), ('public.comparativo_angulos'), ('public.comparativo_diferencias')) t(tabla)
                  where has_table_privilege(ro.rol, t.tabla, p.priv))
           and not exists (
                 select 1 from (values ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(priv)
                   cross join (values ('public.reportes_comparativos'), ('public.comparativo_angulos'), ('public.comparativo_diferencias')) t(tabla)
                  where has_table_privilege('service_role', t.tabla, p.priv))
           and has_table_privilege('service_role', 'public.reportes_comparativos', 'SELECT')
           and has_table_privilege('service_role', 'public.reportes_comparativos', 'INSERT')
           and has_table_privilege('service_role', 'public.reportes_comparativos', 'UPDATE')
           and not exists (
                 select 1 from pg_proc p
                  where p.pronamespace = 'public'::regnamespace and p.proname like 'hu19\_%'
                    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')))
           and not exists (
                 select 1 from pg_proc p
                  where p.pronamespace = 'public'::regnamespace and p.proname like 'hu19\_%' and p.proname not like 'hu19\_%\_antes\_%' and p.proname <> 'hu19_bloquear_truncate'
                    and not has_function_privilege('service_role', p.oid, 'execute')));

    -- ---- E30 · CASCADA: borrar el servicio (con reporte inicial aceptado, su hallazgo enlazado y el reporte comparativo) borra todo SIN error -------------------------
    v_clave := 'E30';
    -- Un fallo aquí NO se oculta como «omitida»: si la FK sin acción de borrado o un candado impiden la cascada, el diseño se corrige antes de seguir (design §2.7).
    begin
      delete from servicios where id = v_serv;
      -- Si las FK hacia HU15 fueran diferibles, la comprobación ocurre al confirmar: se fuerza ahora para que la prueba no la esquive.
      set constraints all immediate;
      r := r || jsonb_build_object('E30_cascada_desde_servicio',
             not exists (select 1 from reportes_comparativos where servicio_id = v_serv)
             and not exists (select 1 from comparativo_angulos where reporte_id = v_rep)
             and not exists (select 1 from comparativo_diferencias where reporte_id = v_rep)
             and not exists (select 1 from reportes_estado_inicial where servicio_id = v_serv)
             and not exists (select 1 from reporte_hallazgos where id = v_hall)
             and not exists (select 1 from inspecciones where servicio_id = v_serv));
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_det = message_text;
      r := r || jsonb_build_object('E30_cascada_desde_servicio', 'FALLO [' || v_state || ']: ' || left(v_det, 100));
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
-- sale en «claves_faltantes» y deja ok = false. Cada clave debe valer true o empezar por «omitida:». E06, E06a y E07 pueden salir «omitida: …» si no hay un
-- segundo servicio sin inspecciones. Un FALLO de E30 (cascada) vale false: es un defecto del diseño, no una omisión.
with e as (
  select array[
    'E01_servicio_pendiente_de_reporte',
    'E02_crear_reporte',
    'E03_crear_idempotente',
    'E04_instantanea_por_angulo',
    'E05_reporte_inicial_aceptado_enlazado',
    'E06a_fuera_de_en_camino_regreso',
    'E06_sin_comparacion_sin_final',
    'E07_ia_apagada_nace_manual',
    'E08_candados_de_la_tabla',
    'E09_reclamo_con_vencimiento',
    'E10_registrar_angulo_idempotente',
    'E11_valor_de_la_ia_inmutable',
    'E12_angulo_no_comparable_rechazado',
    'E13_terminar_analisis_parcial_y_porcentaje_crudo',
    'E14_terminar_idempotente',
    'E15_confirmar_enlazando_un_preexistente',
    'E16_corregir_conserva_lo_que_dijo_la_ia',
    'E17_enlace_invalido',
    'E18_usuario_ajeno_como_inexistente',
    'E19_descartar_y_reabrir',
    'E20_agregar_a_mano',
    'E21_marcar_angulos',
    'E22_confirmar_con_pendientes',
    'E23_confirmar_porcentaje_y_cobertura',
    'E24_porcentaje_tabla_de_casos',
    'E25_confirmar_idempotente',
    'E26_todo_inmutable_tras_confirmar',
    'E27_anonimizacion_de_textos',
    'E27b_textos_en_null_y_el_resto_se_conserva',
    'E28_lecturas_para_el_backend',
    'E29_permisos',
    'E30_cascada_desde_servicio'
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
) as hu19_prueba_ejecutable from t_resultado t cross join e;

rollback;
