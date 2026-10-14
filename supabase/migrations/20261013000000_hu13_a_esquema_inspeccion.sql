-- ============================================================
-- HU13 · MIGRACIÓN A de 4 · esquema de la inspección   (NO EJECUTADA — la ejecuta Sofía)
--
-- Qué hace (todo compatible hacia atrás; las dos tablas tienen 0 filas y el script de la HU33 sigue funcionando sin editarlo):
--   1. inspecciones (cabecera): columnas propias de la HU13, nulables o con default: estado (en_curso|cerrada), cerrada_por,
--      cerrada_at, version_plantilla. NO se tocan las columnas de IA, kilometraje ni aceptación (HU14/15/19).
--      cerrada_por NO lleva FK a auth.users (misma regla de la HU33: el uuid puede quedar huérfano al anonimizar).
--   2. inspeccion_fotos: id (si falta) + intento, estado, clave_toma, metricas, aceptable, problemas, con_advertencias,
--      confirmada_por, confirmada_at. foto_url (text NOT NULL) pasa a guardar la RUTA opaca privada del bucket, nunca una URL.
--      NO hay CHECK sobre angulo: el backend lo valida contra la plantilla ('frontal' de la HU33 sigue siendo válido).
--   3. Índices únicos: una sola toma vigente por (inspeccion_id, angulo); intentos únicos; clave_toma única (idempotencia).
-- Qué NO toca: políticas, privilegios, triggers ni funciones (eso es de las migraciones B y C), ni evidencias_lavado.
-- Guardia: se detiene si faltan las tablas o si las cascadas (servicios → inspecciones → inspeccion_fotos) no son CASCADE.
-- Se puede repetir (if not exists). Verificación: A-verificar.sql · Reversa: A-reversa.sql
-- ============================================================
begin;

do $$
begin
  if to_regclass('public.inspecciones') is null or to_regclass('public.inspeccion_fotos') is null then
    raise exception 'Faltan las tablas inspecciones o inspeccion_fotos: no se continúa';
  end if;
  if not exists (select 1 from pg_constraint k
                  where k.contype = 'f' and k.conrelid = 'public.inspecciones'::regclass
                    and k.confrelid = 'public.servicios'::regclass and k.confdeltype = 'c') then
    raise exception 'inspecciones.servicio_id no es ON DELETE CASCADE hacia servicios: no se continúa';
  end if;
  if not exists (select 1 from pg_constraint k
                  where k.contype = 'f' and k.conrelid = 'public.inspeccion_fotos'::regclass
                    and k.confrelid = 'public.inspecciones'::regclass and k.confdeltype = 'c') then
    raise exception 'inspeccion_fotos.inspeccion_id no es ON DELETE CASCADE hacia inspecciones: no se continúa';
  end if;
end $$;

-- 1. inspecciones: cabecera de la inspección -----------------------------------
alter table public.inspecciones
  add column if not exists estado            text        not null default 'en_curso',
  add column if not exists cerrada_por       uuid,
  add column if not exists cerrada_at        timestamptz,
  add column if not exists version_plantilla integer;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.inspecciones'::regclass and conname = 'inspecciones_estado_check') then
    alter table public.inspecciones add constraint inspecciones_estado_check
      check (estado in ('en_curso', 'cerrada'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.inspecciones'::regclass and conname = 'inspecciones_cierre_check') then
    alter table public.inspecciones add constraint inspecciones_cierre_check
      check (estado <> 'cerrada' or (cerrada_por is not null and cerrada_at is not null));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.inspecciones'::regclass and conname = 'inspecciones_version_plantilla_check') then
    alter table public.inspecciones add constraint inspecciones_version_plantilla_check
      check (version_plantilla is null or version_plantilla >= 1);
  end if;
end $$;

comment on column public.inspecciones.estado is
  'HU13: en_curso | cerrada. El cierre de la captura fotográfica NO es la confirmación del reporte de IA (HU15).';
comment on column public.inspecciones.cerrada_por is 'HU13: user id (auth) del conductor que cerró la captura. Sin FK a auth.users.';
comment on column public.inspecciones.cerrada_at is 'HU13: hora del SERVIDOR (la fija el trigger hu13_inspeccion_antes_update).';
comment on column public.inspecciones.version_plantilla is 'HU13: versión de la plantilla de ángulos con la que se cerró la inspección.';

-- 2. inspeccion_fotos: una fila por toma ----------------------------------------
alter table public.inspeccion_fotos
  add column if not exists id               uuid        not null default gen_random_uuid(),
  add column if not exists intento          integer     not null default 1,
  add column if not exists estado           text        not null default 'subida',
  add column if not exists clave_toma       uuid,
  add column if not exists metricas         jsonb,
  add column if not exists aceptable        boolean,
  add column if not exists problemas        jsonb       not null default '[]'::jsonb,
  add column if not exists con_advertencias boolean     not null default false,
  add column if not exists confirmada_por   uuid,
  add column if not exists confirmada_at    timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.inspeccion_fotos'::regclass and contype = 'p') then
    alter table public.inspeccion_fotos add constraint inspeccion_fotos_pkey primary key (id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.inspeccion_fotos'::regclass and conname = 'inspeccion_fotos_intento_check') then
    alter table public.inspeccion_fotos add constraint inspeccion_fotos_intento_check check (intento >= 1);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.inspeccion_fotos'::regclass and conname = 'inspeccion_fotos_estado_check') then
    alter table public.inspeccion_fotos add constraint inspeccion_fotos_estado_check
      check (estado in ('subida', 'confirmada', 'reemplazada', 'descartada'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.inspeccion_fotos'::regclass and conname = 'inspeccion_fotos_confirmada_check') then
    alter table public.inspeccion_fotos add constraint inspeccion_fotos_confirmada_check
      check (estado <> 'confirmada' or (confirmada_por is not null and confirmada_at is not null));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.inspeccion_fotos'::regclass and conname = 'inspeccion_fotos_problemas_check') then
    alter table public.inspeccion_fotos add constraint inspeccion_fotos_problemas_check
      check (jsonb_typeof(problemas) = 'array');
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.inspeccion_fotos'::regclass and conname = 'inspeccion_fotos_metricas_check') then
    alter table public.inspeccion_fotos add constraint inspeccion_fotos_metricas_check
      check (metricas is null or jsonb_typeof(metricas) = 'object');
  end if;
end $$;

-- 3. Índices únicos --------------------------------------------------------------
-- Una sola toma vigente por ángulo; los intentos de un ángulo no se repiten; la clave de la toma (uuid de la app) es única.
create unique index if not exists inspeccion_fotos_vigente_uq
  on public.inspeccion_fotos (inspeccion_id, angulo) where estado in ('subida', 'confirmada');
create unique index if not exists inspeccion_fotos_intento_uq
  on public.inspeccion_fotos (inspeccion_id, angulo, intento);
create unique index if not exists inspeccion_fotos_clave_toma_uq
  on public.inspeccion_fotos (clave_toma) where clave_toma is not null;

comment on column public.inspeccion_fotos.foto_url is
  'HU13: RUTA opaca PRIVADA dentro del bucket inspecciones-fotos (uuid/uuid.jpg). NUNCA una URL ni un nombre con placa o datos personales; se firma bajo demanda desde el backend.';
comment on column public.inspeccion_fotos.angulo is 'HU13: identificador estable de la plantilla (frontal, trasera, …). Sin CHECK: lo valida el backend.';
comment on column public.inspeccion_fotos.intento is 'HU13: 1, 2, 3… por (inspeccion_id, angulo). Repetir una toma crea una fila nueva y deja la anterior como reemplazada.';
comment on column public.inspeccion_fotos.estado is 'HU13: subida | confirmada | reemplazada | descartada.';
comment on column public.inspeccion_fotos.clave_toma is 'HU13: uuid generado por la app para esta toma; hace idempotente el reintento de una subida.';
comment on column public.inspeccion_fotos.metricas is 'HU13: métricas de calidad medidas por el servidor (nitidez, exposición, resolución, orientación).';
comment on column public.inspeccion_fotos.confirmada_at is 'HU13: hora del SERVIDOR (la fija el trigger hu13_foto_antes_update).';

commit;
