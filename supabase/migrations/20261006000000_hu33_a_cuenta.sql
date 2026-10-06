-- ============================================================
-- HU33 · Migración 1 de 3 · Cuenta: estado, solicitudes, funciones (ADITIVA)
-- No cambia ninguna tabla ni política existente. Reversa:
-- specs/HU33-eliminacion-cuenta/sql/reversas/1-reversa-cuenta.sql
-- Parte del esquema REAL de la base (parte no está versionada en el repo).
-- ============================================================
begin;

-- 0. Verificación previa: si algo no coincide, ABORTA sin cambiar nada --------
do $$
declare
  falta text[] := '{}';
  r     record;
begin
  for r in
    select v.t, v.c
    from (values
      ('clientes','id'),('clientes','user_id'),('clientes','nombre'),('clientes','apellido'),
      ('clientes','cedula'),('clientes','correo'),('clientes','telefono'),
      ('clientes','fecha_nacimiento'),('clientes','fecha_expedicion'),('clientes','lugar_expedicion'),
      ('clientes','tipo_sangre'),('clientes','sexo'),('clientes','foto_perfil_url'),
      ('clientes','foto_cedula_url'),('clientes','reconocimiento_facial_url'),
      ('clientes','rostro_verificado'),('clientes','rostro_verificado_at'),
      ('conductores','id'),('conductores','user_id'),('conductores','nombre'),('conductores','apellido'),
      ('conductores','cedula'),('conductores','licencia_conduccion'),('conductores','vencimiento_licencia'),
      ('conductores','foto_licencia_url'),('conductores','fecha_nacimiento'),('conductores','fecha_expedicion'),
      ('conductores','lugar_expedicion'),('conductores','tipo_sangre'),('conductores','sexo'),
      ('conductores','foto_perfil_url'),('conductores','foto_cedula_url'),
      ('conductores','reconocimiento_facial_url'),('conductores','rostro_verificado'),
      ('conductores','rostro_verificado_at'),('conductores','estado_disponibilidad'),
      ('historial_estados','cambiado_por'),('servicios','cancelado_por'),
      ('servicios','id'),('servicios','cliente_id'),('servicios','conductor_id'),('servicios','vehiculo_id'),
      ('servicios','estado'),('servicios','direccion_recogida'),('servicios','latitud_recogida'),
      ('servicios','longitud_recogida'),('servicios','direccion_entrega'),('servicios','latitud_entrega'),
      ('servicios','longitud_entrega'),('servicios','indicaciones_acceso'),
      ('vehiculos','id'),('vehiculos','cliente_id'),('vehiculos','placa'),('vehiculos','numero_motor'),
      ('vehiculos','chasis'),('vehiculos','vin'),('vehiculos','licencia_transito'),
      ('vehiculos','cedula_propietario'),('vehiculos','propietario_nombres'),
      ('vehiculos','soat_info'),('vehiculos','rtm_info'),
      ('verificaciones_rostro','user_id'),('verificaciones_rostro','didit_session_id'),('verificaciones_rostro','borrado_didit_at'),
      ('licencias_conduccion','conductor_id'),('licencias_conduccion','didit_session_id'),
      ('verificaciones_conductor','conductor_id'),('ubicaciones_conductor','conductor_id'),('ubicaciones_conductor','servicio_id'),
      ('mensajes','remitente_id'),('mensajes','contenido'),
      ('evidencias_lavado','subido_por'),('evidencias_lavado','nota'),
      ('inspecciones','servicio_id'),('inspecciones','observaciones_conductor'),
      ('inspecciones','correcciones_cliente'),
      ('pqrs','usuario_id'),('pqrs','asunto'),('pqrs','descripcion'),('pqrs','respuesta_admin'),('pqrs','estado'),
      ('pagos','servicio_id'),('pagos','estado'),
      ('aceptaciones_politica','user_id')
    ) as v(t, c)
    where not exists (
      select 1 from information_schema.columns k
       where k.table_schema = 'public' and k.table_name = v.t and k.column_name = v.c)
  loop
    falta := falta || (r.t || '.' || r.c);
  end loop;
  if cardinality(falta) > 0 then
    raise exception 'HU33: faltan columnas esperadas: %. No se aplicó nada.', array_to_string(falta, ', ');
  end if;

  if to_regprocedure('public.es_admin()') is null then
    raise exception 'HU33: no existe public.es_admin(). No se aplicó nada.';
  end if;

  -- Los valores neutros deben caber en las columnas.
  if exists (
    select 1 from information_schema.columns k
     where k.table_schema = 'public' and k.character_maximum_length is not null
       and ((k.table_name = 'clientes'    and k.column_name = 'cedula'              and k.character_maximum_length < 14)
         or (k.table_name = 'conductores' and k.column_name in ('cedula','licencia_conduccion') and k.character_maximum_length < 14)
         or (k.table_name = 'clientes'    and k.column_name = 'correo'              and k.character_maximum_length < 32)
         or (k.table_name in ('clientes','conductores') and k.column_name in ('nombre','apellido') and k.character_maximum_length < 9)
         or (k.table_name = 'vehiculos'   and k.column_name = 'placa'               and k.character_maximum_length < 7))
  ) then
    raise exception 'HU33: alguna columna es demasiado corta para el valor neutro. No se aplicó nada.';
  end if;

  -- (1) Toda columna que las funciones ponen en NULL debe admitirlo.
  for r in
    select v.t, v.c
    from (values
      ('clientes','telefono'),('clientes','fecha_nacimiento'),('clientes','fecha_expedicion'),
      ('clientes','lugar_expedicion'),('clientes','tipo_sangre'),('clientes','sexo'),
      ('clientes','foto_perfil_url'),('clientes','foto_cedula_url'),('clientes','reconocimiento_facial_url'),
      ('clientes','rostro_verificado_at'),
      ('conductores','vencimiento_licencia'),('conductores','foto_licencia_url'),
      ('conductores','fecha_nacimiento'),('conductores','fecha_expedicion'),('conductores','lugar_expedicion'),
      ('conductores','tipo_sangre'),('conductores','sexo'),('conductores','foto_perfil_url'),
      ('conductores','foto_cedula_url'),('conductores','reconocimiento_facial_url'),
      ('conductores','rostro_verificado_at'),
      ('servicios','indicaciones_acceso'),
      ('vehiculos','numero_motor'),('vehiculos','chasis'),('vehiculos','vin'),('vehiculos','licencia_transito'),
      ('vehiculos','cedula_propietario'),('vehiculos','propietario_nombres'),
      ('vehiculos','soat_info'),('vehiculos','rtm_info'),
      ('evidencias_lavado','nota'),('inspecciones','correcciones_cliente'),
      ('inspecciones','observaciones_conductor')
    ) as v(t, c)
    join information_schema.columns k
      on k.table_schema = 'public' and k.table_name = v.t and k.column_name = v.c
    where k.is_nullable <> 'YES'
  loop
    falta := falta || (r.t || '.' || r.c || ' (NOT NULL)');
  end loop;
  if cardinality(falta) > 0 then
    raise exception 'HU33: columnas que deben admitir NULL: %. No se aplicó nada.', array_to_string(falta, ', ');
  end if;

  -- (2) Ningún CHECK de estas tablas puede afectar a las columnas que las funciones escriben.
  if exists (
    select 1 from pg_constraint c
     where c.contype = 'c'
       and c.conrelid in ('public.clientes'::regclass, 'public.conductores'::regclass,
                          'public.vehiculos'::regclass, 'public.servicios'::regclass)
       and pg_get_constraintdef(c.oid) ~* '\y(cedula|correo|nombre|apellido|telefono|licencia_conduccion|placa|latitud_recogida|longitud_recogida|latitud_entrega|longitud_entrega|direccion_recogida|direccion_entrega)\y'
  ) then
    raise exception 'HU33: hay CHECK sobre columnas que se anonimizan: %. No se aplicó nada.',
      (select string_agg(c.conrelid::regclass::text || '.' || c.conname, ', ')
         from pg_constraint c
        where c.contype = 'c'
          and c.conrelid in ('public.clientes'::regclass, 'public.conductores'::regclass,
                             'public.vehiculos'::regclass, 'public.servicios'::regclass)
          and pg_get_constraintdef(c.oid) ~* '\y(cedula|correo|nombre|apellido|telefono|licencia_conduccion|placa|latitud_recogida|longitud_recogida|latitud_entrega|longitud_entrega|direccion_recogida|direccion_entrega)\y');
  end if;

  -- Las etiquetas de enum que las funciones comparan por texto deben existir.
  for r in
    select v.e, v.l
    from (values
      ('estado_pago','pendiente'),
      ('estado_pqrs','abierto'),('estado_pqrs','en_proceso'),('estado_pqrs','resuelto'),('estado_pqrs','cerrado'),
      ('estado_servicio','solicitado'),('estado_servicio','conductor_asignado'),
      ('estado_servicio','en_camino_recogida'),('estado_servicio','inspeccion_inicial'),
      ('estado_servicio','en_camino_lavadero'),('estado_servicio','en_lavadero'),
      ('estado_servicio','lavado_en_proceso'),('estado_servicio','lavado_terminado'),
      ('estado_servicio','en_camino_regreso'),('estado_servicio','vehiculo_entregado'),
      ('estado_servicio','servicio_finalizado'),('estado_servicio','cancelado'),
      ('estado_conductor','bloqueado')
    ) as v(e, l)
    where not exists (
      select 1 from pg_enum x join pg_type t on t.oid = x.enumtypid
       where t.typnamespace = 'public'::regnamespace and t.typname = v.e and x.enumlabel = v.l)
  loop
    falta := falta || ('enum ' || r.e || ': ' || r.l);
  end loop;
  if cardinality(falta) > 0 then
    raise exception 'HU33: faltan etiquetas de enum: %. No se aplicó nada.', array_to_string(falta, ', ');
  end if;
end $$;

-- 1. Estado de la cuenta ------------------------------------------------------
-- Sin FK a auth.users: la marca de una cuenta eliminada debe sobrevivir al usuario.
create table public.estado_cuenta (
  user_id                      uuid primary key,
  estado                       text        not null
    check (estado in ('activa','desactivada','eliminando','eliminada')),
  estado_previo                text check (estado_previo in ('activa','desactivada')),   -- para salir de «eliminando»
  desde                        timestamptz not null default now(),
  biometria_revocada_at        timestamptz,
  biometria_reaceptada_at      timestamptz,
  biometria_reaceptada_version varchar(20),
  eliminada_at                 timestamptz,
  solicitud_id                 uuid
);
alter table public.estado_cuenta enable row level security;   -- sin políticas: solo service_role
revoke all on table public.estado_cuenta from public, anon, authenticated;
grant select, insert, update, delete on table public.estado_cuenta to service_role;

-- 2. Solicitudes (eliminación, revocación, reactivación) ----------------------
create table public.solicitudes_eliminacion (
  id                          uuid primary key default gen_random_uuid(),
  tipo                        text not null check (tipo in ('eliminacion','revocacion','reactivacion')),
  canal                       text not null check (canal in ('app','web')),
  estado                      text not null check (estado in ('en_proceso','completada','fallida','rechazada')),
  rol                         text check (rol in ('cliente','conductor')),
  user_id                     uuid,   -- sin FK; null al cerrar una eliminación (RF-56)
  codigo_rechazo              text,
  paso_fallido                text,
  version_documento           varchar(20),
  solicitada_at               timestamptz not null default now(),
  atendida_at                 timestamptz,
  didit_pendiente             boolean not null default false,
  didit_sesiones_pendientes   text[]  not null default '{}',
  didit_sesiones_confirmadas  text[]  not null default '{}',
  didit_intentos              integer not null default 0,
  didit_ultimo_error          text,
  didit_confirmado_at         timestamptz,
  didit_requiere_atencion     boolean not null default false,
  constraint solicitudes_eliminacion_sin_uuid_al_cerrar
    check (tipo <> 'eliminacion' or estado not in ('completada','rechazada') or user_id is null)
);
-- Una sola solicitud abierta por persona y tipo (doble toque, reintentos).
create unique index solicitudes_una_en_curso
  on public.solicitudes_eliminacion (user_id, tipo)
  where user_id is not null and estado in ('en_proceso','fallida');
create index solicitudes_didit_pendiente
  on public.solicitudes_eliminacion (solicitada_at) where didit_pendiente;

alter table public.solicitudes_eliminacion enable row level security;
revoke all on table public.solicitudes_eliminacion from public, anon, authenticated;
grant select on table public.solicitudes_eliminacion to authenticated;
grant select, insert, update, delete on table public.solicitudes_eliminacion to service_role;
create policy solicitudes_admin_lee on public.solicitudes_eliminacion
  for select to authenticated using ((select public.es_admin()));

-- 3. Secuencia de placas neutras (X000001 … X999999: no son placas reales) ----
create sequence public.seq_placa_anonima minvalue 1 maxvalue 999999 start 1;
revoke all on sequence public.seq_placa_anonima from public, anon, authenticated;

-- 4. Funciones ------------------------------------------------------------------

-- 4.1 ¿Algún bloqueo? Devuelve el code o null. Sin efectos. La PQRS abierta NO bloquea.
create or replace function public.bloqueo_cuenta(p_user_id uuid)
returns text language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_cliente uuid; v_conductor uuid;
begin
  select id into v_cliente   from clientes    where user_id = p_user_id;
  select id into v_conductor from conductores where user_id = p_user_id;

  if exists (select 1 from servicios s
              where (s.cliente_id = v_cliente or s.conductor_id = v_conductor)
                and s.estado::text not in ('solicitado','servicio_finalizado','cancelado')) then
    return 'SERVICIO_EN_CURSO';
  end if;
  if v_cliente is not null and exists (
       select 1 from servicios s where s.cliente_id = v_cliente and s.estado::text = 'solicitado') then
    return 'SERVICIOS_SOLICITADOS';
  end if;
  -- El pago pendiente solo se evalúa como CLIENTE (el conductor no paga).
  if v_cliente is not null and exists (
       select 1 from pagos p join servicios s on s.id = p.servicio_id
        where s.cliente_id = v_cliente and p.estado::text = 'pendiente') then
    return 'PAGO_PENDIENTE';
  end if;
  return null;
end $$;

-- 4.2 ¿Queda alguna FK hacia auth.users que impida borrar el usuario? (general, no una lista fija)
-- Cuenta toda FK con NO ACTION o RESTRICT, y las CASCADE de clientes/conductores (borrarían las filas que
-- se conservan). Excluye las de administradores (revisado_por) y aceptaciones_politica (migración 3 / legal).
create or replace function public.fk_que_bloquean_auth()
returns text[] language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(distinct c.conrelid::regclass::text || '.' || a.attname), '{}')
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
   where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
     and (c.confdeltype in ('a', 'r')
          or c.conrelid in ('public.clientes'::regclass, 'public.conductores'::regclass))
     and (c.conrelid::regclass::text, a.attname) not in
         (('verificaciones_conductor', 'revisado_por'), ('verificaciones_rostro', 'revisado_por'),
          ('aceptaciones_politica', 'user_id'));
$$;

-- 4.3 Ids de sesión de Didit de la persona (rostro y, si se pide, licencia).
create or replace function public.sesiones_didit_de(p_user_id uuid, p_incluye_licencia boolean)
returns text[] language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(distinct x), '{}')
    from (
      select v.didit_session_id as x from verificaciones_rostro v
       where v.user_id = p_user_id and v.borrado_didit_at is null   -- las ya borradas por la retención (HU32) se omiten
      union all
      select l.didit_session_id from licencias_conduccion l
        join conductores c on c.id = l.conductor_id
       where p_incluye_licencia and c.user_id = p_user_id
    ) t
   where x is not null and x <> '';
$$;

-- 4.4 Guarda en la solicitud los ids aún no confirmados (idempotente).
create or replace function public.registrar_sesiones_didit(p_solicitud_id uuid, p_user_id uuid, p_incluye_licencia boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_conf text[]; v_pend text[];
begin
  select didit_sesiones_confirmadas, didit_sesiones_pendientes into v_conf, v_pend
    from solicitudes_eliminacion where id = p_solicitud_id for update;
  select coalesce(array_agg(distinct x), '{}') into v_pend
    from unnest(v_pend || sesiones_didit_de(p_user_id, p_incluye_licencia)) x
   where x <> all (v_conf);
  update solicitudes_eliminacion
     set didit_sesiones_pendientes = v_pend, didit_pendiente = cardinality(v_pend) > 0
   where id = p_solicitud_id;
end $$;

-- 4.5 Didit confirmó el borrado (200 o 404) de una sesión.
create or replace function public.confirmar_sesion_didit(p_solicitud_id uuid, p_sesion text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_pend text[];
begin
  update solicitudes_eliminacion
     set didit_sesiones_pendientes  = array_remove(didit_sesiones_pendientes, p_sesion),
         didit_sesiones_confirmadas = didit_sesiones_confirmadas || p_sesion
   where id = p_solicitud_id
  returning didit_sesiones_pendientes into v_pend;
  update solicitudes_eliminacion
     set didit_pendiente = cardinality(v_pend) > 0,
         didit_confirmado_at = case when cardinality(v_pend) = 0 then now() else didit_confirmado_at end,
         didit_requiere_atencion = case when cardinality(v_pend) = 0 then false else didit_requiere_atencion end,
         didit_ultimo_error = case when cardinality(v_pend) = 0 then null else didit_ultimo_error end
   where id = p_solicitud_id;
end $$;

-- 4.6 Didit falló: solo un código corto; a los 7 días pide atención (RF-83).
create or replace function public.fallo_didit(p_solicitud_id uuid, p_codigo text)
returns void language sql security definer set search_path = public, pg_temp as $$
  update solicitudes_eliminacion
     set didit_intentos = didit_intentos + 1,
         didit_ultimo_error = left(p_codigo, 200),
         didit_requiere_atencion = didit_requiere_atencion or solicitada_at < now() - interval '7 days'
   where id = p_solicitud_id;
$$;

-- 4.7 Paso 2 de la eliminación: bloquea, comprueba, marca «eliminando» (atómico).
create or replace function public.iniciar_eliminacion(p_user_id uuid, p_rol text, p_canal text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_estado text; v_cliente uuid; v_conductor uuid; v_bloqueo text; v_sol uuid; v_fk text[];
begin
  v_fk := fk_que_bloquean_auth();
  if cardinality(v_fk) > 0 then
    return jsonb_build_object('error', 'ESQUEMA_NO_LISTO');   -- migración 2 sin ejecutar: no se toca nada
  end if;

  select estado into v_estado from estado_cuenta where user_id = p_user_id for update;
  if v_estado = 'eliminada' then return jsonb_build_object('estado', 'eliminada'); end if;

  select id into v_cliente   from clientes    where user_id = p_user_id;
  select id into v_conductor from conductores where user_id = p_user_id;
  perform 1 from servicios s where s.cliente_id = v_cliente or s.conductor_id = v_conductor for update;

  if v_estado is distinct from 'eliminando' then
    v_bloqueo := bloqueo_cuenta(p_user_id);
    if v_bloqueo is not null then
      insert into solicitudes_eliminacion (tipo, canal, estado, rol, codigo_rechazo, atendida_at)
      values ('eliminacion', p_canal, 'rechazada', p_rol, v_bloqueo, now());
      return jsonb_build_object('bloqueo', v_bloqueo);
    end if;
  end if;

  select id into v_sol from solicitudes_eliminacion
   where user_id = p_user_id and tipo = 'eliminacion' and estado in ('en_proceso','fallida');
  if v_sol is null then
    insert into solicitudes_eliminacion (tipo, canal, estado, rol, user_id)
    values ('eliminacion', p_canal, 'en_proceso', p_rol, p_user_id) returning id into v_sol;
  else
    update solicitudes_eliminacion set estado = 'en_proceso', paso_fallido = null where id = v_sol;
  end if;

  insert into estado_cuenta (user_id, estado, solicitud_id) values (p_user_id, 'eliminando', v_sol)
  on conflict (user_id) do update
    set estado_previo = case when estado_cuenta.estado = 'eliminando' then estado_cuenta.estado_previo
                             else estado_cuenta.estado end,
        estado = 'eliminando', solicitud_id = v_sol,
        desde = case when estado_cuenta.estado = 'eliminando' then estado_cuenta.desde else now() end;

  perform registrar_sesiones_didit(v_sol, p_user_id, true);
  return jsonb_build_object('solicitud_id', v_sol);
end $$;

-- 4.8 Paso 4: anonimiza todo en UNA transacción (idempotente).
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
    delete from ubicaciones_conductor     where conductor_id = v_conductor;
    delete from verificaciones_conductor  where conductor_id = v_conductor;
    delete from licencias_conduccion      where conductor_id = v_conductor;   -- categorías en cascada
    update conductores set nombre = 'Cuenta', apellido = 'eliminada',
                           cedula = 'E-' || v_h, licencia_conduccion = 'E-' || v_h, vencimiento_licencia = null,
                           foto_licencia_url = null, fecha_nacimiento = null, fecha_expedicion = null,
                           lugar_expedicion = null, tipo_sangre = null, sexo = null, foto_perfil_url = null,
                           foto_cedula_url = null, reconocimiento_facial_url = null,
                           rostro_verificado = false, rostro_verificado_at = null,
                           estado_disponibilidad = 'bloqueado'
     where id = v_conductor;
  end if;

  -- Las demás solicitudes (revocación, reactivación) pierden el UUID (RF-56).
  update solicitudes_eliminacion set user_id = null where user_id = p_user_id and id <> p_solicitud_id;
  return jsonb_build_object('ok', true);
end $$;

-- 4.9 Paso 6: después de borrar el usuario de Auth (idempotente).
create or replace function public.cerrar_eliminacion(p_user_id uuid, p_solicitud_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into estado_cuenta (user_id, estado, eliminada_at) values (p_user_id, 'eliminada', now())
  on conflict (user_id) do update
    set estado = 'eliminada', eliminada_at = coalesce(estado_cuenta.eliminada_at, now()),
        desde = now(), solicitud_id = null, estado_previo = null,
        biometria_revocada_at = null, biometria_reaceptada_at = null, biometria_reaceptada_version = null;
  update solicitudes_eliminacion
     set estado = 'completada', user_id = null, paso_fallido = null, atendida_at = coalesce(atendida_at, now())
   where id = p_solicitud_id;
end $$;

-- 4.10 Purga de marcas de cuentas eliminadas: duración del JWT + 1 día (8 mientras no se confirme el valor).
create or replace function public.purgar_cuentas_eliminadas(p_dias integer default 8)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer;
begin
  delete from estado_cuenta
   where estado = 'eliminada' and eliminada_at < now() - make_interval(days => p_dias);
  get diagnostics n = row_count;
  return n;
end $$;

-- 4.11 Revocar la autorización biométrica → cuenta desactivada (una transacción).
create or replace function public.revocar_biometria(p_user_id uuid, p_rol text, p_canal text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_estado text; v_cliente uuid; v_conductor uuid; v_bloqueo text; v_sol uuid;
begin
  select estado into v_estado from estado_cuenta where user_id = p_user_id for update;
  if v_estado in ('eliminando','eliminada') then return jsonb_build_object('estado', v_estado); end if;
  if v_estado = 'desactivada' then return jsonb_build_object('ya_desactivada', true); end if;

  select id into v_cliente   from clientes    where user_id = p_user_id;
  select id into v_conductor from conductores where user_id = p_user_id;
  perform 1 from servicios s where s.cliente_id = v_cliente or s.conductor_id = v_conductor for update;

  v_bloqueo := bloqueo_cuenta(p_user_id);          -- mismo criterio que la eliminación (RF-76)
  if v_bloqueo is not null then
    insert into solicitudes_eliminacion (tipo, canal, estado, rol, user_id, codigo_rechazo, atendida_at)
    values ('revocacion', p_canal, 'rechazada', p_rol, p_user_id, v_bloqueo, now());
    return jsonb_build_object('bloqueo', v_bloqueo);
  end if;

  insert into solicitudes_eliminacion (tipo, canal, estado, rol, user_id, atendida_at)
  values ('revocacion', p_canal, 'completada', p_rol, p_user_id, now()) returning id into v_sol;
  perform registrar_sesiones_didit(v_sol, p_user_id, false);

  delete from verificaciones_rostro where user_id = p_user_id;
  update clientes    set foto_cedula_url = null, reconocimiento_facial_url = null,
                         rostro_verificado = false, rostro_verificado_at = null where id = v_cliente;
  update conductores set foto_cedula_url = null, reconocimiento_facial_url = null,
                         rostro_verificado = false, rostro_verificado_at = null where id = v_conductor;

  insert into estado_cuenta (user_id, estado, biometria_revocada_at) values (p_user_id, 'desactivada', now())
  on conflict (user_id) do update
    set estado = 'desactivada', desde = now(), biometria_revocada_at = now(),
        biometria_reaceptada_at = null, biometria_reaceptada_version = null;
  return jsonb_build_object('solicitud_id', v_sol);
end $$;

-- 4.12 Registrar la nueva aceptación de la biometría (evidencia de la reactivación, §5.6).
create or replace function public.registrar_reaceptacion(p_user_id uuid, p_version text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_estado text; v_sol uuid;
begin
  select estado into v_estado from estado_cuenta where user_id = p_user_id for update;
  if v_estado is distinct from 'desactivada' then return jsonb_build_object('error', 'NO_DESACTIVADA'); end if;

  select id into v_sol from solicitudes_eliminacion
   where user_id = p_user_id and tipo = 'reactivacion' and estado = 'en_proceso';
  if v_sol is null then
    insert into solicitudes_eliminacion (tipo, canal, estado, user_id, version_documento)
    values ('reactivacion', 'app', 'en_proceso', p_user_id, p_version);
  else
    update solicitudes_eliminacion set version_documento = p_version, solicitada_at = now() where id = v_sol;
  end if;
  update estado_cuenta set biometria_reaceptada_at = now(), biometria_reaceptada_version = p_version
   where user_id = p_user_id;
  return jsonb_build_object('ok', true);
end $$;

-- 4.13 Reactivar: exige reaceptación Y verificación posterior a ella.
create or replace function public.reactivar_cuenta(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_estado text; v_re timestamptz; v_ok boolean;
begin
  select estado, biometria_reaceptada_at into v_estado, v_re
    from estado_cuenta where user_id = p_user_id for update;
  if v_estado is distinct from 'desactivada' then return jsonb_build_object('error', 'NO_DESACTIVADA'); end if;
  if v_re is null then return jsonb_build_object('error', 'REACEPTACION_BIOMETRICA_PENDIENTE'); end if;

  select exists (select 1 from clientes    where user_id = p_user_id and rostro_verificado and rostro_verificado_at > v_re)
      or exists (select 1 from conductores where user_id = p_user_id and rostro_verificado and rostro_verificado_at > v_re)
    into v_ok;
  if not v_ok then return jsonb_build_object('error', 'VERIFICACION_PENDIENTE'); end if;

  update estado_cuenta set estado = 'activa', desde = now() where user_id = p_user_id;
  update solicitudes_eliminacion set estado = 'completada', atendida_at = now()
   where user_id = p_user_id and tipo = 'reactivacion' and estado = 'en_proceso';
  return jsonb_build_object('ok', true);
end $$;

-- 5. Concesiones: solo service_role ejecuta las funciones -------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'public.bloqueo_cuenta(uuid)', 'public.fk_que_bloquean_auth()',
    'public.sesiones_didit_de(uuid, boolean)', 'public.registrar_sesiones_didit(uuid, uuid, boolean)',
    'public.confirmar_sesion_didit(uuid, text)', 'public.fallo_didit(uuid, text)',
    'public.iniciar_eliminacion(uuid, text, text)', 'public.anonimizar_cuenta(uuid, uuid)',
    'public.cerrar_eliminacion(uuid, uuid)', 'public.purgar_cuentas_eliminadas(integer)',
    'public.revocar_biometria(uuid, text, text)', 'public.registrar_reaceptacion(uuid, text)',
    'public.reactivar_cuenta(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

commit;
