-- ============================================================
-- HU32 — Políticas legales y aceptación
-- Diseño: specs/HU32-politicas/design.md §4
--
-- Qué hace:
--   1. Crea documentos_legales (versiones de cada documento; una activa por tipo).
--   2. Registra como INACTIVAS las versiones ya aceptadas (terminos 1.0 y privacidad 1.0
--      al 2026-09-30), para que cumplan la llave foránea del paso 4.
--   3. Amplía los tipos permitidos en aceptaciones_politica.
--   4. Exige que (tipo, version) exista en documentos_legales.
--   5. Cambia la política de inserción: el usuario solo puede aceptar la versión ACTIVA.
--   6. Agrega a verificaciones_rostro las columnas de la retención de 30 días.
--
-- RLS sigue activo en todas las tablas. Todo corre en una sola transacción:
-- si un paso falla, no se aplica nada.
-- ============================================================

begin;

-- 1. Registro de versiones de los documentos legales ----------------------
create table public.documentos_legales (
  tipo          varchar(30)  not null,
  version       varchar(20)  not null,
  slug          varchar(60)  not null,
  titulo        varchar(120) not null,
  contenido_md  text         not null,
  vigente_desde timestamptz  not null,
  activo        boolean      not null default false,
  created_at    timestamptz  not null default now(),
  primary key (tipo, version),
  constraint documentos_legales_tipo_check check (tipo in
    ('terminos', 'terminos_conductor', 'privacidad', 'aviso', 'biometria', 'antecedentes', 'servicio'))
);

-- Una sola versión activa por tipo.
create unique index documentos_legales_un_activo
  on public.documentos_legales (tipo) where activo;

alter table public.documentos_legales enable row level security;

-- Lectura pública de las versiones activas (son documentos públicos).
-- Escritura: solo con la service role key (npm run legal:sync), que no pasa por RLS.
create policy documentos_legales_lectura on public.documentos_legales
  for select to anon, authenticated
  using (activo);

-- 2. Versiones ya aceptadas, registradas como inactivas -------------------
insert into public.documentos_legales (tipo, version, slug, titulo, contenido_md, vigente_desde, activo)
select distinct
  a.tipo,
  a.version,
  a.tipo || '-' || a.version,
  'Versión anterior (' || a.tipo || ' ' || a.version || ')',
  '(texto anterior a HU32; ya no está vigente)',
  min(a.aceptado_at) over (partition by a.tipo, a.version),
  false
from public.aceptaciones_politica a
on conflict (tipo, version) do nothing;

-- 3. Tipos nuevos en aceptaciones_politica ---------------------------------
alter table public.aceptaciones_politica
  drop constraint aceptaciones_politica_tipo_check;
alter table public.aceptaciones_politica
  add constraint aceptaciones_politica_tipo_check
  check (tipo in ('terminos', 'terminos_conductor', 'privacidad', 'biometria', 'antecedentes', 'servicio'));

-- 4. Toda aceptación apunta a una versión que existe ------------------------
alter table public.aceptaciones_politica
  add constraint aceptaciones_politica_documento_fk
  foreign key (tipo, version) references public.documentos_legales (tipo, version);

-- 5. Solo se puede aceptar la versión ACTIVA (segunda barrera de RF-11 / CA-12)
drop policy usuario_acepta_politica on public.aceptaciones_politica;
create policy usuario_acepta_politica on public.aceptaciones_politica
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.documentos_legales d
      where d.tipo = aceptaciones_politica.tipo
        and d.version = aceptaciones_politica.version
        and d.activo
    )
  );

-- 6. Retención de fotos biométricas (H-11, RF-20, RF-21) -----------------
alter table public.verificaciones_rostro
  add column didit_session_id    text,
  add column fotos_eliminadas_at timestamptz,
  add column borrado_didit_at    timestamptz,
  add column borrado_error       text;

create index verificaciones_rostro_retencion
  on public.verificaciones_rostro (created_at)
  where fotos_eliminadas_at is null;

commit;
