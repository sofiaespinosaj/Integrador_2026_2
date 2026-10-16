-- ============================================================
-- HU15 · MIGRACIÓN A de D · tablas del reporte de estado inicial   (NO EJECUTADA — la ejecuta Sofía)
--
-- Qué hace: crea reportes_estado_inicial y reporte_hallazgos. Nada las usa todavía: es seguro ejecutarla sola.
--   · Un reporte por (inspección, versión); a lo sumo UNO vigente (no reemplazado) por inspección.
--   · Hallazgos con foto_id (FK a inspeccion_fotos), tipo de un enum cerrado, zona aproximada normalizada, confianza (solo IA),
--     origen (ia | conductor | cliente) y estado (propuesto | confirmado | descartado | agregado_a_mano).
--   · RLS activa y SIN políticas; ningún privilegio para anon ni authenticated (y a service_role solo SELECT, INSERT y UPDATE: se le
--     quita el ALL que Supabase da por defecto; sin DELETE ni TRUNCATE, y además los triggers de la migración B lo impiden): la app NO toca estas tablas, todo va por el backend
--     con la llave de servicio (el cliente ve el reporte y las fotos por el backend, con URL firmadas de vida corta).
--   · NO se tocan las columnas reporte_ia, correcciones_cliente, aceptado_cliente_at… de inspecciones (siguen sin uso).
--   · FK nuevas hacia inspecciones, servicios e inspeccion_fotos con ON DELETE CASCADE: el borrado de un servicio (HU33) sigue
--     funcionando (los candados de la migración B lo permiten, como los de HU13).
-- Guardia: se detiene si falta HU13 (migración A de HU13). Se puede repetir (if not exists).
-- Verificación: A-verificar.sql · Reversa: A-reversa.sql
-- ============================================================
begin;

do $$
begin
  if to_regclass('public.inspecciones') is null or to_regclass('public.inspeccion_fotos') is null or to_regclass('public.servicios') is null then
    raise exception 'Faltan inspecciones, inspeccion_fotos o servicios';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'inspecciones' and column_name = 'cerrada_at') then
    raise exception 'Ejecuta primero la HU13 (falta inspecciones.cerrada_at)';
  end if;
end $$;

create table if not exists public.reportes_estado_inicial (
  id                 uuid primary key default gen_random_uuid(),
  inspeccion_id      uuid not null references public.inspecciones(id) on delete cascade,
  servicio_id        uuid not null references public.servicios(id) on delete cascade,
  version            integer not null check (version >= 1),
  estado             text not null default 'generando'
                       check (estado in ('generando', 'borrador_ia', 'borrador_manual', 'enviado_cliente',
                                         'aceptado', 'con_discrepancia', 'reemplazado')),
  generado_por       text not null check (generado_por in ('ia', 'manual')),
  motivo_manual      text check (motivo_manual in ('ia_apagada', 'fallo_proveedor', 'tiempo_agotado', 'tope_excedido',
                                                   'salida_invalida', 'ajuste_discrepancia')),
  analisis_parcial   boolean not null default false,
  -- Coordinación del análisis asíncrono (sin Redis): quién lo reclamó y cuántas veces.
  reclamado_at       timestamptz,
  intentos           integer not null default 0 check (intentos >= 0),
  lotes_completados  integer not null default 0 check (lotes_completados >= 0),
  llamadas           integer not null default 0 check (llamadas >= 0),
  tokens             integer not null default 0 check (tokens >= 0),
  -- Trazabilidad de IA (sin respuesta cruda: solo su hash).
  proveedor          text,
  modelo             text,
  version_prompt     text,
  hash_respuesta     text,
  -- Flujo humano. Todas las horas las pone la base (now()).
  revisado_por       uuid,
  revisado_at        timestamptz,
  enviado_at         timestamptz,
  respondido_por     uuid,
  respondido_at      timestamptz,
  con_correcciones   boolean,
  comentario_cliente text check (char_length(comentario_cliente) <= 500),
  ronda              integer not null default 0 check (ronda >= 0),
  escalado_at        timestamptz,
  visto_conductor_at timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint reportes_estado_inicial_version_uq unique (inspeccion_id, version),
  constraint reportes_estado_inicial_origen_ck check ((generado_por = 'ia') = (motivo_manual is null)),
  constraint reportes_estado_inicial_enviado_ck
    check (estado not in ('enviado_cliente', 'aceptado', 'con_discrepancia', 'reemplazado') or enviado_at is not null),
  constraint reportes_estado_inicial_aceptado_ck
    check (estado <> 'aceptado' or (respondido_at is not null and respondido_por is not null))
);

-- A lo sumo un reporte vigente por inspección (el anterior queda «reemplazado»).
create unique index if not exists reportes_estado_inicial_vigente_uq
  on public.reportes_estado_inicial (inspeccion_id) where estado <> 'reemplazado';
create index if not exists reportes_estado_inicial_servicio_idx on public.reportes_estado_inicial (servicio_id);
create index if not exists reportes_estado_inicial_generando_idx on public.reportes_estado_inicial (reclamado_at) where estado = 'generando';

create table if not exists public.reporte_hallazgos (
  id                 uuid primary key default gen_random_uuid(),
  reporte_id         uuid not null references public.reportes_estado_inicial(id) on delete cascade,
  foto_id            uuid not null references public.inspeccion_fotos(id) on delete cascade,
  tipo               text not null check (tipo in ('rayon', 'golpe', 'abolladura', 'pieza_faltante', 'alteracion_pintura')),
  -- Zona APROXIMADA (cuadro normalizado 0–1). Las cuatro o ninguna. Un modelo de lenguaje no localiza con precisión.
  zona_x             numeric(5, 4),
  zona_y             numeric(5, 4),
  zona_ancho         numeric(5, 4),
  zona_alto          numeric(5, 4),
  confianza          numeric(4, 3) check (confianza between 0 and 1),
  origen             text not null check (origen in ('ia', 'conductor', 'cliente')),
  estado             text not null default 'propuesto'
                       check (estado in ('propuesto', 'confirmado', 'descartado', 'agregado_a_mano')),
  descripcion        text check (char_length(descripcion) <= 140),
  comentario         text check (char_length(comentario) <= 280),
  no_coincide        boolean not null default false,
  comentario_cliente text check (char_length(comentario_cliente) <= 280),
  autor_id           uuid,
  created_at         timestamptz not null default now(),
  constraint reporte_hallazgos_zona_ck check (
    (zona_x is null and zona_y is null and zona_ancho is null and zona_alto is null)
    or (zona_x is not null and zona_y is not null and zona_ancho is not null and zona_alto is not null
        and zona_x >= 0 and zona_y >= 0 and zona_ancho > 0 and zona_alto > 0
        and zona_x + zona_ancho <= 1 and zona_y + zona_alto <= 1)),
  constraint reporte_hallazgos_confianza_ck check ((confianza is not null) = (origen = 'ia'))
);
create index if not exists reporte_hallazgos_reporte_idx on public.reporte_hallazgos (reporte_id);
create index if not exists reporte_hallazgos_foto_idx on public.reporte_hallazgos (foto_id);

-- Permisos: solo el backend (service_role), con SELECT, INSERT y UPDATE. Nada se borra por la API (las cascadas corren como el dueño).
alter table public.reportes_estado_inicial enable row level security;   -- sin políticas
alter table public.reporte_hallazgos enable row level security;         -- sin políticas
-- Supabase concede ALL a service_role (y a anon/authenticated) por defecto en las tablas nuevas: se quita TODO y se vuelve a dar
-- solo lo necesario. Sin DELETE, TRUNCATE, REFERENCES ni TRIGGER para nadie (además, los triggers de la migración B lo impiden).
revoke all on table public.reportes_estado_inicial from public, anon, authenticated, service_role;
revoke all on table public.reporte_hallazgos from public, anon, authenticated, service_role;
grant select, insert, update on table public.reportes_estado_inicial to service_role;
grant select, insert, update on table public.reporte_hallazgos to service_role;

commit;
