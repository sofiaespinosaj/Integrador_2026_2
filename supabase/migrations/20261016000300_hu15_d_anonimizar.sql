-- ============================================================
-- HU15 · MIGRACIÓN D de D · anonimización de comentarios del reporte (HU33)   (NO EJECUTADA — la ejecuta Sofía)
--
-- Cambia UN objeto compartido de HU33: anonimizar_cuenta. Mínimo y compatible hacia atrás: cuatro UPDATE nuevos que dejan en NULL
-- (a) los comentarios de hallazgos escritos por la persona (reporte_hallazgos.comentario por autor_id), (b) el comentario del cliente
-- sobre el reporte y (c) sobre cada hallazgo, y (d) al anonimizar a un CONDUCTOR, los comentarios de todos los hallazgos de los
-- reportes de sus servicios con origen distinto de «cliente» (los hallazgos de IA no llevan autor_id, así que (a) no los alcanza). El reporte y los hallazgos SE CONSERVAN sin vínculo a la identidad. Todo lo demás
-- queda LITERAL. Los candados de la migración B dejan estos UPDATE (solo poner NULL) incluso en un reporte aceptado.
-- Guardia: se detiene si el cuerpo vigente NO es el de HU33 (md5 37b2d1cf778a4222445e05f3a69840a8, sin \r) ni el de esta migración (md5 3c000832dcf552bcc03964e0c754a449).
-- Si la base tiene otro cuerpo (alguien lo cambió), la migración NO se aplica y hay que rehacerla sobre el cuerpo vigente.
--
-- PRERREQUISITO ANTES DE EJECUTAR ESTA MIGRACIÓN: el md5 REAL de anonimizar_cuenta en la base de Supabase debe ser IGUAL al md5 «viejo»
-- de esta guardia. Sofía lo consultó el 2026-10-16 con specs/HU15-reporte-estado-inicial/consultas/01-prerrequisitos-hu15.sql (solo lectura;
-- campo md5_anonimizar_cuenta) y coincide (resultado-prerrequisitos.md). Si alguien cambia la función antes de ejecutar esta migración, la
-- guardia la detiene; entonces se repite la consulta y se rehace la migración sobre el cuerpo vigente.
-- Aviso obligatorio al equipo: quien hizo HU33 (anonimizar_cuenta, DELETE /cuenta) · npm run test:hu33 debe seguir en 107/107.
-- Verificación: D-verificar.sql · Reversa: D-reversa.sql (restaura el cuerpo de HU33)
-- ============================================================
begin;

do $$
begin
  if to_regclass('public.reporte_hallazgos') is null then
    raise exception 'Ejecuta primero las migraciones A y B de HU15';
  end if;
end $$;

do $$
declare
  v_md5 text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v_md5
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'anonimizar_cuenta';
  if v_md5 is null or v_md5 not in ('37b2d1cf778a4222445e05f3a69840a8', '3c000832dcf552bcc03964e0c754a449') then
    raise exception 'anonimizar_cuenta no es la definición esperada (md5 %): no se continúa', v_md5;
  end if;
end $$;

create or replace function public.anonimizar_cuenta(p_user_id uuid, p_solicitud_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_estado text; v_cliente uuid; v_conductor uuid; v_bloqueo text; v_h text; v_sin text[];
begin
  select estado into v_estado from estado_cuenta where user_id = p_user_id for update;
  if v_estado is distinct from 'eliminando' then
    raise exception 'ANONIMIZAR_SIN_INICIAR' using errcode = 'P0001';
  end if;

  select id into v_cliente   from clientes    where user_id = p_user_id;
  select id into v_conductor from conductores where user_id = p_user_id;
  perform 1 from servicios s where s.cliente_id = v_cliente or s.conductor_id = v_conductor for update;

  v_bloqueo := bloqueo_cuenta(p_user_id);          -- defensa: pudo colarse una petición en vuelo
  if v_bloqueo is not null then
    -- Sale de «eliminando» (si no, la cuenta quedaría atrapada). Las sesiones de Didit ya borradas
    -- siguen registradas en didit_sesiones_confirmadas de la solicitud.
    update estado_cuenta
       set estado = coalesce(estado_previo, 'activa'), estado_previo = null, solicitud_id = null, desde = now()
     where user_id = p_user_id;
    update solicitudes_eliminacion
       set estado = 'rechazada', codigo_rechazo = v_bloqueo, user_id = null, atendida_at = now()
     where id = p_solicitud_id;
    return jsonb_build_object('bloqueo', v_bloqueo);
  end if;

  -- Ninguna sesión de Didit puede perderse al borrar sus filas.
  select coalesce(array_agg(x), '{}') into v_sin
    from unnest(sesiones_didit_de(p_user_id, true)) x
   where not exists (select 1 from solicitudes_eliminacion s
                      where s.id = p_solicitud_id
                        and (x = any (s.didit_sesiones_pendientes) or x = any (s.didit_sesiones_confirmadas)));
  if cardinality(v_sin) > 0 then
    raise exception 'DIDIT_SESIONES_NO_REGISTRADAS' using errcode = 'P0001';
  end if;

  -- Texto libre y registros de la persona (sirven para cliente, conductor o ninguno).
  delete from verificaciones_rostro where user_id = p_user_id;
  update mensajes           set contenido = 'Mensaje eliminado' where remitente_id = p_user_id;
  update evidencias_lavado  set nota = null                     where subido_por  = p_user_id;
  -- HU15: comentarios libres del reporte inicial escritos por esta persona (conductor o cliente).
  update reporte_hallazgos set comentario = null where autor_id = p_user_id and comentario is not null;
  update pqrs set asunto = 'Contenido eliminado', descripcion = 'Contenido eliminado',
                  respuesta_admin = case when respuesta_admin is null then null else 'Contenido eliminado' end
   where usuario_id = p_user_id and estado::text in ('resuelto','cerrado');

  if v_cliente is not null then
    v_h := substr(md5(v_cliente::text), 1, 12);
    update servicios set direccion_recogida = 'Dirección eliminada', latitud_recogida = 0, longitud_recogida = 0,
                         direccion_entrega  = 'Dirección eliminada', latitud_entrega  = 0, longitud_entrega  = 0,
                         indicaciones_acceso = null
     where cliente_id = v_cliente;
    update inspecciones i set correcciones_cliente = null
      from servicios s where s.id = i.servicio_id and s.cliente_id = v_cliente;
    -- HU15: el comentario del cliente sobre el reporte y sobre cada hallazgo (el reporte se conserva sin vínculo a la identidad).
    update reportes_estado_inicial r set comentario_cliente = null
      from servicios s where s.id = r.servicio_id and s.cliente_id = v_cliente and r.comentario_cliente is not null;
    update reporte_hallazgos h set comentario_cliente = null
      from reportes_estado_inicial r join servicios s on s.id = r.servicio_id
     where h.reporte_id = r.id and s.cliente_id = v_cliente and h.comentario_cliente is not null;
    -- Decisión: el rastro GPS del conductor termina en la dirección del cliente.
    delete from ubicaciones_conductor
     where servicio_id in (select s.id from servicios s where s.cliente_id = v_cliente);
    delete from vehiculos v
     where v.cliente_id = v_cliente and not exists (select 1 from servicios s where s.vehiculo_id = v.id);
    update vehiculos set placa = 'X' || lpad(nextval('public.seq_placa_anonima')::text, 6, '0'),
                         numero_motor = null, chasis = null, vin = null, licencia_transito = null,
                         cedula_propietario = null, propietario_nombres = null, soat_info = null, rtm_info = null
     where cliente_id = v_cliente and placa !~ '^X[0-9]{6}$';
    update clientes set nombre = 'Cuenta', apellido = 'eliminada',
                        cedula = 'E-' || v_h, correo = 'e-' || v_h || '@eliminada.invalid', telefono = null,
                        fecha_nacimiento = null, fecha_expedicion = null, lugar_expedicion = null,
                        tipo_sangre = null, sexo = null, foto_perfil_url = null, foto_cedula_url = null,
                        reconocimiento_facial_url = null, rostro_verificado = false, rostro_verificado_at = null
     where id = v_cliente;
  end if;

  if v_conductor is not null then
    v_h := substr(md5(v_conductor::text), 1, 12);
    update inspecciones i set observaciones_conductor = null
      from servicios s where s.id = i.servicio_id and s.conductor_id = v_conductor;
    -- HU15: los comentarios que el conductor escribió sobre CUALQUIER hallazgo de los reportes de sus servicios. Los hallazgos de IA
    -- no llevan autor_id y el candado no deja cambiarlo, así que no los cubre el UPDATE por autor_id de arriba. Los de origen «cliente»
    -- son texto del cliente y no se tocan aquí.
    update reporte_hallazgos h set comentario = null
      from reportes_estado_inicial r join servicios s on s.id = r.servicio_id
     where h.reporte_id = r.id and s.conductor_id = v_conductor and h.origen <> 'cliente' and h.comentario is not null;
    delete from ubicaciones_conductor     where conductor_id = v_conductor;
    delete from verificaciones_conductor  where conductor_id = v_conductor;
    delete from licencias_conduccion      where conductor_id = v_conductor;   -- categorías en cascada
    update conductores set nombre = 'Cuenta', apellido = 'eliminada',
                           cedula = 'E-' || v_h, licencia_conduccion = 'E-' || v_h, vencimiento_licencia = null,
                           foto_licencia_url = null, fecha_nacimiento = null, fecha_expedicion = null,
                           lugar_expedicion = null, tipo_sangre = null, sexo = null, foto_perfil_url = null,
                           foto_cedula_url = null, reconocimiento_facial_url = null,
                           rostro_verificado = false, rostro_verificado_at = null,
                           estado_disponibilidad = 'inactivo'
     where id = v_conductor;
  end if;

  -- Las demás solicitudes (revocación, reactivación) pierden el UUID (RF-56).
  update solicitudes_eliminacion set user_id = null where user_id = p_user_id and id <> p_solicitud_id;
  return jsonb_build_object('ok', true);
end $$;

do $$
begin
  if (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p
       where p.pronamespace = 'public'::regnamespace and p.proname = 'anonimizar_cuenta') is distinct from '3c000832dcf552bcc03964e0c754a449' then
    raise exception 'La función quedó distinta de la esperada: se revierte todo';
  end if;
end $$;

commit;
