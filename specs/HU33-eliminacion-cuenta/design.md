# HU33 — Eliminación de cuenta · Diseño (Fase 2)

- **Estado:** **Aprobado con correcciones por Sofía (2026-10-06)**; las correcciones a–h ya están aplicadas (PQRS no bloquea, verificación previa ampliada, `fk_que_bloquean_auth` general, salida de `eliminando`, pago solo como cliente, purga a 8 días). Parte de [requirements.md](requirements.md) (aprobado con ajustes) y [diagnostico.md](diagnostico.md) v2.
- **Alcance:** entregas 1 y 2 (eliminación desde la app, solicitudes, estado de cuenta, revocación y desactivación). El enlace web es una nota (§7).
- **Regla de esta fase:** las migraciones van **como archivos y no se ejecutan**. Las ejecuta Sofía, una por una, en el SQL Editor (puertas de aprobación).
- ⚠ **Supuestos sobre columnas.** No tengo el listado de columnas de varias tablas (`mensajes`, `pqrs`, `pagos`, `inspecciones`, `evidencias_lavado`, `ubicaciones_conductor`, `verificaciones_conductor`, nombres `servicios.*_entrega`…). La **primera tarea** de `tasks.md` es [sql/02-consulta-columnas-y-restricciones.sql](sql/02-consulta-columnas-y-restricciones.sql) (solo lectura, la corre Sofía); **con su resultado se ajustan las migraciones y este documento antes de escribirlas como archivo**. La migración 1 conserva además una verificación que aborta sin cambiar nada (§3.1). **Mientras no llegue ese resultado, el SQL de §3 es un borrador.**

## 1. Resumen del diseño

| Pieza | Decisión |
|---|---|
| **Dónde ocurre el borrado** | Backend (NestJS), con la llave de servicio. El id sale **solo** del token. |
| **Atomicidad** | Toda la parte de base de datos va en **funciones SQL transaccionales** (`SECURITY DEFINER`, `search_path` fijo, `execute` solo para `service_role`). Lo que no es transaccional (Didit, Auth) se ordena para ser **repetible**. |
| **Estado de la cuenta** | Tabla `estado_cuenta` (`activa` / `desactivada` / `eliminando` / `eliminada`), leída por un guard nuevo que **falla cerrado**. Sin fila = `activa`. |
| **Registro** | Tabla `solicitudes_eliminacion` (eliminación, revocación, reactivación), con el estado de Didit. Lectura solo para el administrador. |
| **Reintento** | La misma llamada `DELETE /cuenta`: continúa donde quedó. |
| **Didit** | Los ids de sesión se guardan en la solicitud **antes** de borrar filas; un reintento programado los confirma. |
| **Migraciones** | Tres archivos, cada uno con su reversa (§3). |

## 2. Decisiones de diseño derivadas

1. **Una sola llamada de reintento.** No hay `POST /cuenta/reintentar`: `DELETE /cuenta` es idempotente y, si la cuenta ya está `eliminando`, continúa. Menos superficie.
2. **Los bloqueos se comprueban donde se bloquean las filas.** `iniciar_eliminacion` toma el bloqueo de los servicios de la persona, comprueba y marca `eliminando` **en la misma transacción**. Desde ese instante el guard impide crear servicios nuevos; los servicios `solicitado` y en curso ya estaban descartados. Así **la ventana se reduce a peticiones que ya iban en vuelo** (p. ej. un `POST /servicios` que pasó el guard antes de marcar `eliminando`) y el borrado en Didit (irreversible) ocurre **después** del bloqueo. `anonimizar_cuenta` comprueba **otra vez**; si encuentra un bloqueo, **sale de `eliminando`** (vuelve al estado anterior), cierra la solicitud como `rechazada` con el `code` y devuelve `{bloqueo}`: la persona no queda atrapada. **Lo que no se puede deshacer** son las sesiones de Didit ya borradas; **quedan registradas** en `didit_sesiones_confirmadas` de esa solicitud.

3. **Quitar FK, no `SET NULL`** (diagnóstico §3.2). Migración 2 y 3.
4. **Valores neutros únicos** derivados del **id de la fila** (no del UUID de Auth): `E-` + 12 hex de `md5(id)`; correo `e-<hex>@eliminada.invalid`; placa `X` + 6 dígitos de una secuencia (no puede ser una placa colombiana real). Son estables: repetir la anonimización da el mismo resultado.
5. **El conductor anonimizado queda `inactivo`** en `estado_disponibilidad`. El enum `estado_conductor` solo tiene `disponible`, `ocupado` e `inactivo` (consulta 03): **no se agregan valores a tipos existentes**. **Aviso para el equipo:** la asignación de conductores ya debe excluir a los `inactivo` y conviene que además excluya cuentas que no estén `activa` en `estado_cuenta`; y **un administrador no debe reactivar (poner `disponible`) a un conductor cuya cédula empiece por `E-`**.
6. **`GET /me` y la sesión llevan `estadoCuenta`** (campo nuevo y aditivo) para que la app sepa si la cuenta está desactivada o a medias de eliminarse.
7. **`AuthGateway.deleteUser` pasa a ignorar `user_not_found`.** Cambio mínimo en código existente: hace idempotente el paso de Auth (RF-35) y no afecta al deshacer-registro.
8. **El reintento de Didit vive en un scheduler del módulo nuevo**, no en `RetencionScheduler` (cambio quirúrgico: la retención de la HU32 no se toca).

## 3. Base de datos (archivos propuestos; no se ejecutan)

Archivos: la migración 1 está en `supabase/migrations/20261006000000_hu33_a_cuenta.sql`; **las migraciones 2 y 3 viven en `specs/HU33-eliminacion-cuenta/sql/pendientes/` (con sus reversas) y solo pasan a `supabase/migrations/` en sus puertas (T17 y T19)**, para que un `supabase db push` no pueda ejecutarlas antes. La reversa 1 está en `sql/reversas/`. Ninguna reversa va en `supabase/migrations/`.

**Orden y dependencias**

| # | Migración | Aditiva | Depende de | Qué pasa si falta |
|---|---|---|---|---|
| 1 | Tablas + funciones + concesiones | Sí | Nada | — |
| 2 | Quitar FK hacia `auth.users` (7 columnas, **sin** `aceptaciones_politica`) | No, pero reversible mientras nadie haya eliminado | 1 | `iniciar_eliminacion` devuelve `ESQUEMA_NO_LISTO` (503 `ELIMINACION_NO_DISPONIBLE`) **antes de tocar nada** |
| 3 | Quitar FK de `aceptaciones_politica` | No | 2 + decisión de legal | Con la FK (opción A) la evidencia se borra en cascada con el usuario; es aceptable hasta que legal decida |

### 3.1 Migración 1 — tablas, funciones y concesiones

```sql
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
      ('estado_conductor','inactivo')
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
                           estado_disponibilidad = 'inactivo'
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
```

**Reversa 1** (`sql/reversas/1-reversa-cuenta.sql`). ⚠ Borra `estado_cuenta` y `solicitudes_eliminacion`: **pierde la evidencia de eliminaciones, revocaciones y reactivaciones**. Solo antes de usarse en datos reales.

```sql
begin;
drop function if exists public.reactivar_cuenta(uuid);
drop function if exists public.registrar_reaceptacion(uuid, text);
drop function if exists public.revocar_biometria(uuid, text, text);
drop function if exists public.purgar_cuentas_eliminadas(integer);
drop function if exists public.cerrar_eliminacion(uuid, uuid);
drop function if exists public.anonimizar_cuenta(uuid, uuid);
drop function if exists public.iniciar_eliminacion(uuid, text, text);
drop function if exists public.fallo_didit(uuid, text);
drop function if exists public.confirmar_sesion_didit(uuid, text);
drop function if exists public.registrar_sesiones_didit(uuid, uuid, boolean);
drop function if exists public.sesiones_didit_de(uuid, boolean);
drop function if exists public.fk_que_bloquean_auth();
drop function if exists public.bloqueo_cuenta(uuid);
drop sequence if exists public.seq_placa_anonima;
drop table if exists public.solicitudes_eliminacion;
drop table if exists public.estado_cuenta;
commit;
```

### 3.2 Migración 2 — quitar las FK hacia `auth.users` (sin `aceptaciones_politica`)

No toca ninguna FK entre tablas de `public`. Nombres reales de las FK desconocidos: **se buscan por tabla y columna** y se imprimen (`notice`) con su definición, para que la reversa sea exacta.

```sql
-- ============================================================
-- HU33 · Migración 2 de 3 · Quitar FK hacia auth.users (7 columnas)
-- Requiere la migración 1. Reversa: sql/pendientes/2-reversa-fk-auth.sql
-- ============================================================
begin;
do $$
declare r record; extra text[];
begin
  for r in
    select c.conrelid::regclass::text as tabla, c.conname, a.attname,
           pg_get_constraintdef(c.oid) as definicion
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
      join (values ('clientes','user_id'),('conductores','user_id'),('servicios','cancelado_por'),
                   ('historial_estados','cambiado_por'),('mensajes','remitente_id'),
                   ('pqrs','usuario_id'),('evidencias_lavado','subido_por')) v(t, col)
        on c.conrelid = ('public.' || v.t)::regclass and a.attname = v.col
     where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
  loop
    raise notice 'HU33: se quita % % (%)', r.tabla, r.conname, r.definicion;
    execute format('alter table %s drop constraint %I', r.tabla, r.conname);
  end loop;

  -- Si queda otra FK no prevista, se informa: la eliminación responderá ESQUEMA_NO_LISTO.
  extra := public.fk_que_bloquean_auth();
  if cardinality(extra) > 0 then
    raise notice 'HU33: quedan FK hacia auth.users NO previstas (hay que decidir qué hacer): %', array_to_string(extra, ', ');
  end if;
end $$;
commit;
```

Son las 7 columnas del RF-26 sin `aceptaciones_politica` (que va sola en la 3): `clientes.user_id`, `conductores.user_id`, `servicios.cancelado_por`, `historial_estados.cambiado_por`, `mensajes.remitente_id`, `pqrs.usuario_id` y `evidencias_lavado.subido_por`.

**Reversa 2 (comprobada contra el JSON de T01 y la nota de Sofía).** Coincide con las reglas reales: **`CASCADE` en `clientes.user_id` y `conductores.user_id`; `NO ACTION` en las otras cinco** (`servicios.cancelado_por`, `historial_estados.cambiado_por`, `mensajes.remitente_id`, `pqrs.usuario_id`, `evidencias_lavado.subido_por`). **`administradores.user_id` es `CASCADE` y no interviene** (el administrador no se elimina en esta HU). Vuelve a crear las FK **`not valid`** (no revisa las filas ya anonimizadas, que tendrían UUID huérfano; sí valida lo nuevo). Los nombres y reglas salen del `notice` de la migración; si no coinciden, ajustar:

```sql
begin;
alter table public.clientes           add constraint clientes_user_id_fkey           foreign key (user_id)       references auth.users(id) on delete cascade not valid;
alter table public.conductores        add constraint conductores_user_id_fkey        foreign key (user_id)       references auth.users(id) on delete cascade not valid;
alter table public.servicios          add constraint servicios_cancelado_por_fkey    foreign key (cancelado_por) references auth.users(id) not valid;
alter table public.historial_estados  add constraint historial_estados_cambiado_por_fkey foreign key (cambiado_por) references auth.users(id) not valid;
alter table public.mensajes           add constraint mensajes_remitente_id_fkey      foreign key (remitente_id)  references auth.users(id) not valid;
alter table public.pqrs               add constraint pqrs_usuario_id_fkey            foreign key (usuario_id)    references auth.users(id) not valid;
alter table public.evidencias_lavado  add constraint evidencias_lavado_subido_por_fkey foreign key (subido_por)   references auth.users(id) not valid;
commit;
```

### 3.3 Migración 3 — quitar la FK de `aceptaciones_politica` (decisión de legal)

```sql
-- HU33 · Migración 3 de 3 · Conservar la evidencia de aceptación sin vínculo con Auth.
-- Solo si legal elige la opción B (diagnóstico, pregunta 7). Reversa: sql/pendientes/3-reversa-fk-aceptaciones.sql
begin;
do $$
declare r record;
begin
  for r in
    select c.conname, pg_get_constraintdef(c.oid) as definicion
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
     where c.conrelid = 'public.aceptaciones_politica'::regclass and c.contype = 'f'
       and c.confrelid = 'auth.users'::regclass and a.attname = 'user_id'
  loop
    raise notice 'HU33: se quita % (%)', r.conname, r.definicion;
    execute format('alter table public.aceptaciones_politica drop constraint %I', r.conname);
  end loop;
end $$;
commit;
```

**Reversa 3:** `alter table public.aceptaciones_politica add constraint aceptaciones_politica_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade not valid;` (en `begin; … commit;`).

> **Sin la migración 3** (opción A) el borrado funciona igual: al borrar el usuario de Auth la evidencia se borra en cascada. `fk_que_bloquean_auth()` **no** incluye `aceptaciones_politica` a propósito.

### 3.4 Qué comprobar tras cada puerta (consultas de solo lectura, las preparo en la tarea)

1. Tras la 1: existen las 2 tablas con RLS activo y la política `solicitudes_admin_lee`; las 13 funciones tienen `execute` solo para `service_role` (`has_function_privilege`).
2. Tras la 2: `select public.fk_que_bloquean_auth()` devuelve `{}`.
3. Tras la 3: ninguna FK de `aceptaciones_politica` apunta a `auth.users`.

## 4. Backend

### 4.1 Estructura (Clean Architecture con puertos)

```
backend/src/cuenta/
  domain/        codigos.ts (códigos y mensajes), estado-cuenta.ts (tipos)
  application/   cuenta.repository.ts          (puerto: llama a las funciones SQL)
                 didit-borrado.gateway.ts      (puerto: borrarSesion(id))
                 eliminar-cuenta.use-case.ts · revocar-biometria.use-case.ts
                 reaceptar-biometria.use-case.ts · reactivar-cuenta.use-case.ts
                 reintentar-didit.service.ts · purgar-eliminadas.service.ts
  infrastructure supabase-cuenta.repository.ts · didit-borrado.adapter.ts (envuelve DiditApiClient)
  presentation/  cuenta.controller.ts · admin-solicitudes.controller.ts
                 estado-cuenta.guard.ts · decorators/permite-cuenta.decorator.ts
  cuenta.module.ts · cuenta.scheduler.ts
```

Cambios mínimos en código existente: `app.module.ts` (módulo y guard), `auth.service.ts` (`estadoCuenta` en `usuarioDeSesion`), `supabase-auth.gateway.ts` (`deleteUser` ignora `user_not_found`), `me.controller.ts`/`aceptaciones.controller.ts`/`didit.controller.ts`/`auth.controller.ts` (solo un decorador cada uno), `app.module.ts` (límite `eliminacion` en el `ThrottlerModule`).

### 4.2 Guard de estado de cuenta

- **Orden global:** `JwtAuthGuard` → **`EstadoCuentaGuard`** → `RolesGuard` → `PoliticasGuard` → `RequiereAceptacionGuard`. Va **antes** de `RolesGuard` para que una cuenta eliminada reciba 401 y no el 403 de «Completa tu registro».
- **Qué hace** (rutas no públicas): lee `estado_cuenta` por clave primaria **en cada petición, sin caché**.

| Estado en `estado_cuenta` | Respuesta |
|---|---|
| sin fila | pasa (`activa`) |
| `eliminada` | **401** «Tu sesión expiró. Inicia sesión de nuevo» |
| `activa` | pasa |
| `desactivada` o `eliminando` | pasa **solo** si el handler lo permite con `@PermiteCuenta(...)`; si no, 403 `CUENTA_DESACTIVADA` o 409 `ELIMINACION_EN_CURSO` |
| error al leer | **503** `ESTADO_CUENTA_NO_DISPONIBLE` (**falla cerrado**) |

- **Decorador** `@PermiteCuenta('desactivada', 'eliminando')`: lista los estados **adicionales** a `activa` que acepta la ruta.

| Ruta | `@PermiteCuenta` |
|---|---|
| `GET /me` | `desactivada`, `eliminando` |
| `DELETE /cuenta` | `desactivada`, `eliminando` |
| `POST /cuenta/biometria/reaceptar`, `POST /cuenta/reactivar` | `desactivada` |
| `GET /aceptaciones/estado`, `GET /aceptaciones/pendientes`, `POST /aceptaciones` | `desactivada` |
| `POST /didit/session`, `POST /didit/verify-status` | `desactivada` (+ exige reaceptación, abajo) |
| `POST /auth/logout` | `desactivada`, `eliminando` |
| `POST /auth/login`, `POST /auth/refresh`, `GET /legal*` | públicas (el guard no corre) |
| `/didit/licencia/*`, el resto | ninguno |

- **Reaceptación pendiente:** `DiditController` lleva además `@ExigeReaceptacionBiometrica()`; si la cuenta está `desactivada` y `biometria_reaceptada_at` es nulo, responde 403 `REACEPTACION_BIOMETRICA_PENDIENTE`. (El guard `RequiereAceptacion('biometria')` existente no basta: la fila vieja de `aceptaciones_politica` sigue pasando; ver §5.6.)
- Deja `req.estadoCuenta` para que `/me` lo devuelva sin leer dos veces.

### 4.3 Contrato HTTP

| Método y ruta | Quién | Respuesta |
|---|---|---|
| `DELETE /cuenta` | autenticado con o sin rol, no admin; `@AllowWithoutRole`, `@PermitePoliticasPendientes`; **sin parámetros ni cuerpo** | **200** `{ estado: 'completada', diditPendiente: boolean }` |
| `POST /cuenta/biometria/revocar` | cliente o conductor | **200** `{ estado: 'desactivada', diditPendiente }` |
| `POST /cuenta/biometria/reaceptar` | `desactivada`; cuerpo `{ version }` | **200** `{ ok: true }` |
| `POST /cuenta/reactivar` | `desactivada` | **200** `{ estado: 'activa' }` |
| `GET /admin/solicitudes-eliminacion?estado=&tipo=&diditPendiente=` | solo `admin` | **200** lista sin datos personales (ids de sesión de Didit **excluidos**) |

**Errores** (todos con `{ statusCode, message, code }`; el resto de errores del filtro compartido no cambia):

| Estado | `code` | Cuándo | Mensaje (resumen) |
|---|---|---|---|
| 401 | — | sin token / cuenta `eliminada` | «Debes iniciar sesión» / «Tu sesión expiró. Inicia sesión de nuevo» |
| 403 | — | administrador | «Un administrador no puede eliminar su cuenta desde la app» |
| 403 | `CUENTA_DESACTIVADA` | ruta no permitida | «Tu cuenta está desactivada. Reactívala o elimínala» |
| 403 | `REACEPTACION_BIOMETRICA_PENDIENTE` | Didit sin reaceptar | «Acepta de nuevo la autorización biométrica para continuar» |
| 409 | `SERVICIO_EN_CURSO` | RF-10 | «Tienes un servicio en curso. Podrás continuar cuando termine» (**no promete cancelar**) |
| 409 | `SERVICIOS_SOLICITADOS` | RF-11 | «Cancela tus servicios solicitados antes de continuar. Si alguno está a menos de 2 horas de la recogida, podrás cancelarlo cuando pase la hora de recogida» |
| 409 | `PAGO_PENDIENTE` | RF-12 | «Tienes un pago pendiente. Págalo antes de continuar» |
| 409 | `ELIMINACION_EN_CURSO` | cualquier ruta con la cuenta `eliminando` | «Tu eliminación quedó a medias. Termínala para continuar» |
| 409 | `VERSION_NO_VIGENTE` | `reaceptar` con otra versión | el existente de la HU28 |
| 409 | `REACTIVACION_INCOMPLETA` | `reactivar` sin verificación posterior | «Verifica tu identidad para reactivar tu cuenta» |
| 500 | `ELIMINACION_FALLIDA` | falla un paso (la cuenta queda `eliminando`) | «No pudimos terminar de eliminar tu cuenta. Intenta de nuevo» |
| 503 | `ESTADO_CUENTA_NO_DISPONIBLE` | RF-44 | «Servicio no disponible. Intenta de nuevo en unos minutos» |
| 503 | `ELIMINACION_NO_DISPONIBLE` | `ESQUEMA_NO_LISTO` (migración 2 pendiente) | «La eliminación de cuentas aún no está disponible» |
| 429 | — | límite `eliminacion` por IP (5 / 15 min) | el mensaje del `ThrottlerModule` |

### 4.4 Orden de la eliminación, fallos e idempotencia

```mermaid
sequenceDiagram
  autonumber
  participant App
  participant API as Backend (guards + caso de uso)
  participant DB as Postgres (funciones)
  participant Didit
  participant Auth as Supabase Auth
  App->>API: DELETE /cuenta (token)
  API->>API: JWT → EstadoCuentaGuard (lee estado_cuenta)
  API->>Auth: getUserRole(id) (¿admin?)
  API->>DB: iniciar_eliminacion(id, rol, 'app')
  alt bloqueo o esquema no listo
    DB-->>API: {bloqueo} / {error}
    API-->>App: 409 code / 503 (nada cambió; solicitud «rechazada»)
  else
    DB-->>API: {solicitud_id}  (cuenta = eliminando, ids de Didit guardados)
    loop por cada sesión pendiente
      API->>Didit: DELETE sesión (404 = borrada)
      API->>DB: confirmar_sesion_didit / fallo_didit
    end
    API->>DB: anonimizar_cuenta(id, solicitud)  (una transacción)
    API->>Auth: deleteUser(id) (user_not_found = éxito)
    API->>DB: cerrar_eliminacion(id, solicitud) (tombstone + completada)
    API-->>App: 200 { completada, diditPendiente }
    App->>App: cerrar sesión local + aviso
  end
```

| Si falla… | Qué queda | Qué hace el sistema | Qué ve la persona |
|---|---|---|---|
| `iniciar_eliminacion` | Nada cambió | 500/503 con `code` | Mensaje y «Reintentar» |
| **Didit** | Cuenta `eliminando`, sesiones pendientes guardadas | **No bloquea**: sigue; `fallo_didit` | Nada especial; al final `diditPendiente: true` |
| `anonimizar_cuenta` encuentra un **bloqueo** (petición en vuelo, p. ej. un `POST /servicios`) | Nada anonimizado; la cuenta **vuelve a su estado anterior**; solicitud `rechazada` con el `code`; sesiones de Didit ya borradas registradas en ella | **409** con el `code` | El mensaje del bloqueo; no queda atrapada |
| `anonimizar_cuenta` falla por otra causa | Transacción revertida: datos intactos, cuenta `eliminando` | Solicitud `fallida` (`paso_fallido = anonimizar`) y 500 `ELIMINACION_FALLIDA` | «No pudimos terminar… Intenta de nuevo» y «Reintentar» |
| `deleteUser` | Datos anonimizados, usuario de Auth vivo, cuenta `eliminando` (el guard lo bloquea todo salvo reintento) | `fallida` (`auth`) y 500 | Igual; **ni datos sin acceso ni acceso con datos útiles** |
| `cerrar_eliminacion` | Auth borrado, cuenta `eliminando` | `fallida` (`cerrar`); el reintento lo termina | Igual |
| Corte de red del teléfono | Cualquiera de los anteriores | Nada: el servidor siguió | «Reintentar»; continúa o responde 200 |

**Idempotencia:** `iniciar_eliminacion` reutiliza la solicitud abierta (índice único parcial) y la cuenta `eliminando`; `anonimizar_cuenta` calcula los mismos neutros y no reasigna placas ya neutras; `deleteUser` ignora `user_not_found`; `cerrar_eliminacion` usa `on conflict`. Dos llamadas simultáneas: la segunda choca con el índice único (23505) y el repositorio **repite `iniciar_eliminacion` una vez**.

**Registros (RNF-02):** el `Logger` recibe solo `solicitudId`, el paso y el `code`; **nunca** correo, nombre, cédula ni ids de sesión de Didit. Hay una prueba que espía el `Logger`.

### 4.5 Reintento de Didit y purga (scheduler propio)

`CuentaScheduler` (`@nestjs/schedule`), **al arrancar y a las 3:30 a. m. de Bogotá** (después de la retención): (1) `ReintentarDiditService`: lee solicitudes con `didit_pendiente`, intenta cada sesión, confirma o `fallo_didit`; con más de 7 días enciende `didit_requiere_atencion` (RF-83); (2) `PurgarEliminadasService`: `purgar_cuentas_eliminadas(dias)`, con `CUENTA_MARCA_DIAS` (por omisión **8**; configurar como duración del JWT + 1). Ambas fallan sin tumbar el arranque (como la retención) y registran solo conteos. **Limitación (DD-6):** solo corren con el backend encendido.

## 5. Revocación, desactivación y reactivación

**5.1 Estados:** `activa` → (revocar) → `desactivada` → (reaceptar + verificar) → `activa`; `activa`/`desactivada` → (eliminar) → `eliminando` → `eliminada`.

**5.2 Revocar** (`revocar_biometria`, una transacción): comprueba RF-10, RF-11 y RF-12 (el mismo criterio que la eliminación), registra la solicitud `revocacion` (`completada`), guarda los ids de Didit de **rostro** (no los de licencia), borra `verificaciones_rostro`, deja `foto_cedula_url`, `reconocimiento_facial_url` y `rostro_verificado` en su estado vacío y marca `desactivada`. Después el caso de uso borra en Didit con la misma garantía (§4.4).

**5.3 Qué puede hacer una cuenta desactivada:** ver el perfil, leer documentos, aceptar documentos, reaceptar y verificar con Didit, reactivar, **eliminarse**, cerrar sesión (tabla §4.2).

**5.4 Servicios:** una cuenta desactivada **no puede crear servicios** (el guard responde `CUENTA_DESACTIVADA` en `POST /servicios`).

**5.5 Interacción con la identidad:** `rostro_verificado = false` ya manda a una cuenta activa a «Verifica tu identidad»; por eso la app resuelve primero `estadoCuenta` (§6.1).

**5.6 «Aceptar de nuevo» la misma versión de biometría — opciones** (`aceptaciones_politica` tiene `unique(user_id, tipo, version)` y no admite UPDATE ni DELETE)

| Opción | Cómo | Costo | Evaluación |
|---|---|---|---|
| **A (recomendada)** | La reaceptación se registra en `estado_cuenta` (`biometria_reaceptada_at`, `…_version`) y en una solicitud `tipo = 'reactivacion'` con la versión; el guard exige `biometria_reaceptada_at` para `/didit/*`; `reactivar_cuenta` exige verificación **posterior** a esa fecha. | **Sin tocar `aceptaciones_politica`**. Dos filas más por reactivación. Es la evidencia (fecha y versión) de la nueva aceptación. | Cumple RF-74 y la regla de no cambiar la tabla de evidencia. Se pierde solo la uniformidad: la prueba de «aceptó» queda en dos sitios. |
| B | Pedir una **versión nueva** del documento de biometría para cada reactivación. | Legal tendría que publicar una versión cada vez; imposible a demanda. | Descartada. |
| C | Cambiar `aceptaciones_politica` (permitir varias aceptaciones de la misma versión, p. ej. otra clave única con fecha). | Migración sobre la tabla de evidencia, cambios de RLS y de HU32/HU28. | Descartada **sin tu aprobación** (la pides tú). |
| D | Solo verificar la identidad otra vez, sin nueva aceptación. | Cero | Descartada: contradice RF-74 (la revocación se debe revertir con consentimiento). |

**Flujo con A:** la app muestra el texto vigente de la autorización con su casilla → `POST /cuenta/biometria/reaceptar { version }` (el servidor compara con la vigente; 409 `VERSION_NO_VIGENTE` si cambió; si la persona no tiene aceptada la vigente, primero `POST /aceptaciones`) → verificación con Didit (`/didit/session` y `/didit/verify-status`, ya permitidos) → `POST /cuenta/reactivar` (la función exige `rostro_verificado_at > biometria_reaceptada_at`) → `activa`.

```mermaid
sequenceDiagram
  participant App
  participant API
  participant DB
  App->>API: POST /cuenta/biometria/revocar
  API->>DB: revocar_biometria()  (rostro vacío, solicitud revocación, desactivada)
  API-->>App: 200 { desactivada }
  Note over App: estadoCuenta = desactivada → pantalla «Tu cuenta está desactivada»
  App->>API: POST /cuenta/biometria/reaceptar { version }
  API->>DB: registrar_reaceptacion() (fecha + versión; solicitud reactivación)
  App->>API: POST /didit/session → verify-status
  API->>DB: clientes/conductores.rostro_verificado_at = now()
  App->>API: POST /cuenta/reactivar
  API->>DB: reactivar_cuenta() (exige verificación posterior)
  API-->>App: 200 { activa }
```

## 6. App (Expo Go)

> **Cambio posterior (2026-10-06):** El enlace «Eliminar mi cuenta» **solo aparece con el perfil creado** (en «Mi perfil»). Decisión de Sofía (2026-10-06) después de probarlo en el celular: en las pantallas previas (elegir conductor o cliente, políticas, verificar identidad) distraía y se repetía en cada paso. **Consecuencia:** una cuenta sin perfil no tiene ruta para eliminarse dentro de la app (el endpoint sí la admite, RF-06); se cubrirá con el enlace web (entrega 3). **Riesgo sin verificar:** Google Play suele exigir que quien crea la cuenta en la app pueda borrarla desde la app. Lo que dicen §6.1 y §6.2 sobre ofrecer el enlace en `sinRol`, `politicasPendientes` y `sinVerificar` **ya no aplica**: el enlace va solo en el modo «perfil completado» de `perfil.tsx` y la pantalla `cuenta` solo se abre con `estado === 'conSesion'`.

### 6.1 Estado y navegación

- `AuthUser` suma `estadoCuenta?: 'activa' | 'desactivada' | 'eliminando'` (lo entrega `/me`, el login y la renovación).
- `Estado` suma `'cuentaDesactivada'` y `'eliminacionPendiente'`, que `estadoDe` resuelve **antes** de `sinRol`: `eliminando` → `eliminacionPendiente`; `desactivada` → `cuentaDesactivada`.
- `app/_layout.tsx`: dos `Stack.Protected` nuevos (`cuenta/desactivada`, `cuenta/eliminacion-pendiente`) y las pantallas `cuenta/eliminar` y `cuenta/revocar` accesibles en **todos los estados con sesión** salvo `cargando`/`sinConexion`/`sinSesion` (así pueden eliminar también quien está en `sinRol`, `politicasPendientes` o `sinVerificar`: son el caso frecuente, 22 identidades frente a 5 clientes).
- `AuthContext` suma `cuentaEliminada()` (cierra localmente con el aviso «Tu cuenta fue eliminada», **sin** llamar a `/auth/logout`, que ya no tiene sesión).

### 6.2 Pantallas y componentes (`features/cuenta/`)

| Pieza | Qué hace |
|---|---|
| `domain/cuenta.ts` | Constantes (`PALABRA_CONFIRMACION = 'ELIMINAR'`), `confirmacionValida(texto)` (sin mayúsculas ni espacios al borde), mensajes por `code`, textos de «qué se borra / qué se conserva». |
| `application/useEliminarCuenta.ts` | Estados `idle` / `enviando` / `bloqueada(code)` / `fallida` / `sinConexion`; una referencia impide el segundo envío; llama a `DELETE /cuenta`; en éxito, `cuentaEliminada()`. |
| `application/useRevocarBiometria.ts`, `useReactivarCuenta.ts` | Análogos. |
| `infrastructure/cuentaApi.ts` | `eliminar`, `revocar`, `reaceptar`, `reactivar` con el cliente `api` existente. |
| `presentation/EnlaceCuenta.tsx` | Botones «Revocar autorización biométrica» y «Eliminar mi cuenta» (variantes `secundario`/peligro) que se insertan en `perfil.tsx` **encima de «Cerrar sesión»**; solo si `role !== 'admin'`. Mismo enlace de una línea en `completar-registro`, `aceptar-politicas` y `verifica-identidad`. |
| `app/cuenta/eliminar.tsx` | `FondoLavado` (safe area, flecha de volver), «Qué se borra / qué se conserva», aviso «no se puede deshacer», aviso de que **las PQRS abiertas no podrán responderse**, campo para escribir `ELIMINAR`, botón deshabilitado hasta acertar, estados de carga y error con `Aviso`, bloqueos con su mensaje y botón «Ver mis servicios» cuando el `code` es `SERVICIOS_SOLICITADOS` o `SERVICIO_EN_CURSO`. |
| `app/cuenta/revocar.tsx` | Aviso de consecuencias («tu cuenta quedará desactivada y tendrás que verificar de nuevo tu identidad»), confirmación con un toque extra. |
| `app/cuenta/desactivada.tsx` | Explica el estado; casilla con el texto vigente de la autorización biométrica; **«Reactivar mi cuenta»** (`reaceptar` → `BotonVerificacionDidit` → `reactivar`); enlace «Eliminar mi cuenta»; «Cerrar sesión». |
| `app/cuenta/eliminacion-pendiente.tsx` | «Tu eliminación quedó a medias»; botón **«Terminar de eliminar»** (misma llamada) y «Cerrar sesión». |

Interfaz: `tipografia` de `core/ui/tema.ts`, ningún texto fuera de su casilla (`flexShrink`, líneas con `flex: 1`), nunca `NaN` ni `undefined` (se muestran solo textos de `domain/cuenta.ts`), **sin mostrar el rol**, todo en español. Cambios en `Home`, `FondoLavado` y `perfil.tsx`: **ninguno en los dos primeros**; en `perfil.tsx`, la inserción de un componente.

### 6.3 Qué ve la persona

```mermaid
sequenceDiagram
  actor P as Persona
  participant U as Pantalla eliminar
  participant H as useEliminarCuenta
  participant API
  P->>U: Mi perfil → «Eliminar mi cuenta»
  U-->>P: qué se borra, qué se conserva, no se puede deshacer
  P->>U: escribe ELIMINAR → botón habilitado
  P->>U: «Eliminar definitivamente»
  U->>H: ejecutar() (una referencia evita el doble toque)
  H->>API: DELETE /cuenta
  alt 200
    API-->>H: { completada, diditPendiente }
    H->>U: cuentaEliminada()
    U-->>P: pantalla de inicio de sesión + «Tu cuenta fue eliminada»
  else 409 con code
    API-->>H: bloqueo
    U-->>P: mensaje del bloqueo (no se borró nada)
  else 500 / sin red
    U-->>P: «No pudimos terminar…» + «Reintentar» (misma llamada)
  end
```

Si `diditPendiente` es `true`, el aviso agrega **«Pedimos a nuestro proveedor de verificación borrar tus fotos; ese paso puede tardar»** y **no** afirma que ya se borraron.

## 7. Enlace web (entrega 3; nota, no se implementa en esta rama)

> **Google Play (verificado 2026-10-06):** el enlace web es **obligatorio** para publicar, y un **enlace dentro de la app que lleve a esa página** vale como alternativa a la ruta de eliminación dentro de la app. Por eso, cuando exista la URL, conviene un enlace discreto «Eliminar mi cuenta» en las pantallas previas al perfil que **abra la página web** (no el flujo de eliminación de la app). Fuente: https://support.google.com/googleplay/android-developer/answer/13327111

Debe incluir **Google desde la primera versión** (inicio de sesión en el navegador con Supabase, sin SMTP) además de correo y contraseña, y **reutilizar `DELETE /cuenta`** con el token de esa sesión (el servidor no tiene un camino de borrado distinto: solo borra la cuenta del token). Respuesta uniforme exista o no el correo, límite por IP, URL estable para Google Play (requiere decidir dónde se despliega el backend), URL de redirección en Supabase y en Google. Por diseño, la entrega 1 ya deja el contrato listo (`canal = 'web'` existe en la tabla).

## 8. Plan de pruebas

### 8.1 Unitarias (Vitest)

- **Backend:** `EstadoCuentaGuard` (matriz estado × decorador × ruta pública; **falla cerrado** con error de lectura; `eliminada` → 401); `EliminarCuentaUseCase` (orden exacto de llamadas; bloqueo → nada más se llama; Didit falla → sigue; `anonimizar` falla → no se llama a Auth; `deleteUser` con `user_not_found` → éxito; reintento tras cada paso); casos de uso de revocar, reaceptar y reactivar; `ReintentarDiditService` (200/404 confirman, 500 deja pendiente, 7 días enciende `requiere_atencion`); `PurgarEliminadasService`; `AuthService.usuarioDeSesion` con `estadoCuenta`; el filtro de errores con `code` (sin cambiar los demás cuerpos); **espía del `Logger`: ningún correo, nombre, cédula ni id de Didit**.
- **App:** `confirmacionValida`; `useEliminarCuenta` (doble toque = una llamada, cada `code`, sin red, reintento); `estadoDe` (orden con los dos estados nuevos); `AuthContext.cuentaEliminada`; pruebas de **contrato de fuente** (como las de la HU28) para que las pantallas usen `tipografia`, `FondoLavado` y no muestren el rol.

### 8.2 e2e del backend (Vitest, con fakes, sin base real)

Borra la **propia**; **no la ajena** (id en URL → 404; id en cuerpo → 400 por propiedad no permitida; token de otro rol no sirve); `409` con cada bloqueo y sin cambios; **401** sin token y con cuenta `eliminada`; **403** admin; **cuenta con `role = null`** elimina bien; token anterior rechazado tras eliminar; desactivada: matriz de rutas permitidas y `CUENTA_DESACTIVADA` en `POST /servicios`; `ELIMINACION_EN_CURSO`; **503 fail-closed**; reintento tras fallo; límite `eliminacion`. Línea base: no empeorar (RNF-09).

### 8.3 `test:hu33` (por HTTP contra el backend, escribe en la base compartida: **solo con confirmación de Sofía**)

Archivo `backend/scripts/probar-flujo-hu33.mjs`, mismo estilo que `probar-flujo-hu28.mjs` (`npm run test:hu33`, `HU33_API_URL` por omisión `http://localhost:3000`; recomendado un backend de prueba en el puerto 3100).

**Regla RNF-04: ningún camino borra una cuenta real**

1. **Nada se recibe de fuera:** no hay argumentos ni variables que acepten un correo, un id o un token. El script **solo** conoce las cuentas que **crea él** en esta corrida.
2. **Marca propia:** cada cuenta se crea con correo `hu33-<corrida>-<n>@example.com` y `app_metadata.hu33_prueba = <corrida>` (UUID de la corrida).
3. **Verificación antes de cualquier borrado:** una única función `cuentaDePrueba(id)` vuelve a leer el usuario con la llave de servicio y exige a la vez: el id está en el conjunto en memoria de lo creado, el correo empieza con el prefijo y `app_metadata.hu33_prueba` es la corrida actual. Si algo falla, **aborta la corrida entera** y no borra nada. Todo borrado y toda llamada a `DELETE /cuenta` pasan por ella.
4. **`DELETE /cuenta` solo se llama con el token de la propia cuenta temporal** (el endpoint no acepta ids), así que aun un error del script no podría apuntar a otra persona.
5. **Barrido de restos propios:** al empezar y al terminar, solo cuentas con **prefijo y marca** `hu33_prueba` (nunca por coincidencia parcial de correo).
6. **Antes de crear nada:** comprueba que el backend responde, que las migraciones 1 y 2 están aplicadas (`fk_que_bloquean_auth()` vacío) y avisa con qué base va a escribir; sin confirmación, no escribe.
7. **Limpieza en `finally` y con SIGINT/SIGTERM**, solo de lo creado; verifica «limpieza en 0».
8. **Ningún SQL de apoyo** (reinicios, consultas de verificación) acepta una cuenta por correo: si hacen falta, filtran por la **marca** `hu33_prueba`, no por un correo escrito.

**Escenarios** (cada uno con cuentas y filas temporales en **todas** las tablas y archivos de prueba en Storage donde corresponda; las tablas hoy vacías se **siembran**):

| # | Escenario | Verifica |
|---|---|---|
| S1 | Cliente completo (perfil, vehículo con y sin servicios, servicios cancelados y finalizados, mensajes, evidencias, inspección, PQRS cerrada, pago `pagado`, aceptaciones, verificación facial) elimina | 200; **sin nombre, cédula, correo, teléfono, foto ni acceso**; usuario de Auth inexistente; servicios con dirección/coordenadas neutras y precio, tipo y fechas intactos; vehículo sin servicios borrado y con servicios anonimizado; texto libre propio neutralizado y el de la otra parte intacto; historial, evidencias y pagos conservados; solicitud `completada` sin UUID |
| S2 | Un caso por bloqueo | `SERVICIO_EN_CURSO` (con un estado intermedio y con `vehiculo_entregado`), `SERVICIOS_SOLICITADOS`, `PAGO_PENDIENTE` (solo como cliente; un conductor con un pago pendiente de un servicio **sí** puede eliminar): 409, **nada cambió**; **una PQRS abierta no bloquea**: elimina y la PQRS queda intacta (`usuario_id` huérfano) mientras la cerrada se neutraliza; con todo cerrado, elimina |
| S3 | Cuenta **sin perfil** y cuenta **sin rol** | 200 y limpieza total (caso frecuente) |
| S4 | Conductor con licencia, categorías, GPS y verificaciones | filas borradas; `conductores` anonimizado con cédula y licencia neutras y únicas **y `estado_disponibilidad = 'inactivo'`**; servicios atendidos conservan los datos del cliente; con servicio en curso, 409 |
| S5 | Tokens previos | 401 en todos los endpoints; login con el correo falla; refresh falla |
| S6 | **Volver a registrarse** | mismo correo y misma cédula, licencia y placa se registran sin 409; **volver a entrar con Google** con ese correo crea un UUID nuevo sin rastro de la cuenta anterior (se comprueba con la API de administración; el inicio de sesión de Google real queda a prueba manual) |
| S7 | Dos eliminaciones **simultáneas** y un reintento | una sola solicitud; mismo resultado final |
| S7b | **Bloqueo tardío** | con la cuenta temporal en `eliminando` (estado fijado por la propia cuenta de prueba), crear un servicio `solicitado` **directamente en la base**; reintentar `DELETE /cuenta` → **409** `SERVICIOS_SOLICITADOS`, la cuenta **vuelve a `activa`**, la solicitud queda `rechazada` y no se anonimizó nada (nombre y cédula intactos) |
| S8 | **Triggers reales** (`clientes_proteger`, `conductores_proteger`, `servicios_proteger`, `servicios_historial`) | `anonimizar_cuenta` **no falla** y **no crea filas** en `historial_estados`. `servicios_historial` es `AFTER INSERT OR UPDATE OF estado`: **sembrar servicios ya crea filas de historial**, así que el conteo «antes» se toma **después de sembrar**, y la comprobación es que `anonimizar_cuenta` **no cambia ese conteo**. *Si sembrar un estado intermedio falla por el trigger de historial, el script lo informa; no desactiva ningún trigger.* |
| S9 | Revocar → desactivada → reaceptar → verificar (con `rostro_verificado_at` simulado por la propia cuenta temporal) → reactivar | `CUENTA_DESACTIVADA` en `POST /servicios`; `REACEPTACION_BIOMETRICA_PENDIENTE`; `reactivar` falla sin verificación posterior; evidencia en `estado_cuenta` y solicitudes |
| S10 | Desactivada elimina | funciona |
| S11 | Didit | con ids de sesión inexistentes → 404 → `didit_pendiente = false` |
| S12 | Seguridad de la tabla | con el token de un cliente de prueba: `solicitudes_eliminacion` y `estado_cuenta` **no devuelven filas** y no aceptan escritura; con un administrador de prueba, `solicitudes_eliminacion` se lee (RLS) |
| S13 | Sin rastro | para las cuentas y los ids creados: 0 filas con sus datos personales, 0 archivos huérfanos en Storage; las filas anonimizadas que **quedan por diseño** se cuentan y se borran al final por id |

**Modo `--didit-simulado` (opcional):** arranca un servidor Didit falso local y exige `HU33_API_URL` explícito de un backend iniciado con `DIDIT_API_URL` apuntando a él (no se puede forzar un 500 en el Didit real). Verifica: 500 → eliminación **no bloqueada**, solicitud `completada` con `didit_pendiente = true`, sin afirmar borrado; al volver a responder 200, el reintento deja `didit_pendiente = false`.

### 8.4 Pruebas manuales en Expo Go (cuenta desechable que crea Sofía)

Opción visible solo para cliente/conductor y **no** para el administrador · aviso completo sin desbordes ni `NaN` · botón deshabilitado hasta escribir `ELIMINAR` (con espacios y minúsculas) · bloqueos con cada mensaje (con un servicio `solicitado` y a menos de 2 h) · doble toque = una solicitud · **modo avión** al confirmar y «Reintentar» · eliminación con éxito → inicio de sesión con el aviso · iniciar sesión de nuevo con ese correo falla · volver a registrar el mismo correo y cédula · **volver a entrar con Google** crea cuenta nueva · desde `sinRol`, `politicasPendientes` y `sinVerificar` aparece «Eliminar mi cuenta» · revocar → pantalla «desactivada» → reaceptar y verificar con Didit → vuelve la app · eliminar desde la pantalla de desactivada · interrupción a medias → «Terminar de eliminar» · iPhone y Android, ~320 dp.

## 8.5 Resultado de T01 aplicado (2026-10-06)

Contrastado con el JSON de la consulta 02 (el mensaje llegó **cortado** después de los índices únicos de `pagos`; la parte de `fk_hacia_auth_users`, `columnas_con_ids_de_didit` y los índices de las demás tablas se pide de nuevo en `sql/03-etiquetas-enums.sql`):

- **Todas las tablas existen** (16 con `inspeccion_fotos`) y **todas las columnas supuestas existen**, salvo una: `pqrs.respuesta` es **`pqrs.respuesta_admin`** (corregido en la verificación previa y en `anonimizar_cuenta`).
- **Ningún CHECK** afecta a `clientes`, `conductores`, `vehiculos` ni `servicios` (no hay CHECK de placa): la placa neutra `X000001` cabe. Los CHECK que sí existen son de otras tablas: `mensajes_contenido_check` (1 a 1000 caracteres: «Mensaje eliminado» cumple), `pagos_monto_check`, `evidencias_lavado_tipo_check`, `licencias_conduccion_estado_check`, `verificaciones_rostro_*` y `aceptaciones_politica_tipo_check`.
- **Todas las columnas que se ponen en `NULL` admiten `NULL`** (`is_nullable = YES`); `mensajes.contenido`, `clientes.nombre/apellido/cedula/correo`, `conductores.nombre/apellido/cedula/licencia_conduccion` y `servicios.direccion_*`/`latitud_*`/`longitud_*` son `NOT NULL` y reciben valor neutro. Longitudes: `cedula` 50, `correo` 150, `licencia_conduccion` 50, `nombre`/`apellido` 100, `placa` 7: los neutros caben.
- **Índices únicos confirmados:** `clientes` (cédula, correo, user_id), `conductores` (cédula, licencia_conduccion, user_id), `licencias_conduccion` (`conductor_id` y `upper(numero_licencia)`), `aceptaciones_politica` (user_id, tipo, versión), `inspecciones` (servicio, tipo). Los de `vehiculos` y demás: pendientes de `sql/03`.
- **Triggers confirmados:** `clientes_proteger` y `conductores_proteger` (BEFORE UPDATE, `proteger_campos_perfil`), `servicios_proteger` (BEFORE UPDATE), `servicios_historial` (**AFTER INSERT OR UPDATE OF estado**), `servicios_precio` (BEFORE INSERT), `servicios_updated_at`, `pagos_updated_at`, `pqrs_updated_at`, `licencias_conduccion_updated_at`.
- **`conductores.estado_disponibilidad` es el enum `estado_conductor`**; la verificación previa comprueba que exista `inactivo` (los valores reales son `disponible`, `ocupado` e `inactivo`; una versión anterior de este diseño suponía `bloqueado`, que **no existe**).
- **`evidencias_lavado.subido_por` e `historial_estados.cambiado_por` admiten `NULL`**; `mensajes.remitente_id` y `pqrs.usuario_id` no (se mantienen como UUID huérfano, como estaba diseñado).
- **`ubicaciones_conductor` tiene `servicio_id`**: `anonimizar_cuenta` (cliente) borra el GPS de los servicios del cliente.
- **`sesiones_didit_de`** omite las sesiones de `verificaciones_rostro` con `borrado_didit_at` no nulo (ya borradas por la retención de la HU32); **las de `licencias_conduccion` se mantienen**.

## 9. Riesgos y lo que necesito de ti

| Riesgo | Mitigación |
|---|---|
| Nombres de columnas supuestos | Verificación al inicio de la migración 1 (aborta sin cambios). **Opcional:** pásame `columnas_public` de las tablas citadas y los ajusto antes. |
| El borrado en Didit es irreversible | Se hace **después** del bloqueo definitivo (§2.2) y con ids guardados en la solicitud. |
| `anonimizar_cuenta` no verificada contra los triggers reales | S8 con triggers reales; si falla se corrige la función, **no se desactiva ningún trigger**. |
| El reintento de Didit solo corre con el backend encendido | Documentado; el administrador ve `didit_pendiente` y `didit_requiere_atencion`. |
| Conductor anonimizado `inactivo` | Aviso al equipo: la asignación ya debe excluir `inactivo` y conviene que excluya cuentas no `activa`; un administrador no debe reactivar a un conductor con cédula `E-…`. |
| `deleteUser` pasa a ignorar `user_not_found` | Cambio mínimo; afecta también al deshacer-registro (inocuo). |
| JWT hasta 7 días | La marca de cuenta eliminada dura **8 días** (JWT + 1) y se purga también al arrancar; **verificar la duración configurada** en Supabase y ajustar `CUENTA_MARCA_DIAS`. |

**Decisiones tomadas (Sofía, 2026-10-06)**

1. Reactivación: **opción A** (§5.6). 2. Las tres migraciones, con las correcciones a–d. 3. Conductor anonimizado **`inactivo`** (corregido: `bloqueado` no existe en el enum). 4. «Eliminar mi cuenta» también en `sinRol`, `politicasPendientes` y `sinVerificar`. 5. Correo `hu33-<corrida>-<n>@example.com`, marca `app_metadata.hu33_prueba` y backend en el puerto **3100**.

**Una desviación mía, a confirmar:** al salir de `eliminando` por un bloqueo tardío (e), la cuenta vuelve a su **estado anterior** (`activa` o `desactivada`), no siempre a `activa`, para no saltarse una revocación vigente. Por eso `estado_cuenta` lleva `estado_previo`.
