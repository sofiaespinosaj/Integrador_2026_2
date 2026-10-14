-- ============================================================
-- HU04 — Licencias de Conducción y Categorías Autorizadas (Didit)
--
-- Qué hace:
--   1. Crea la tabla catálogo public.categorias_licencia con las
--      categorías oficiales del Código Nacional de Tránsito de Colombia.
--   2. Crea la tabla public.licencias_conduccion vinculada al conductor.
--   3. Crea la tabla asociativa public.licencia_categorias_autorizadas
--      que almacena las categorías que tiene aprobadas el conductor.
--   4. Activa Row Level Security (RLS) en todas las tablas creadas.
--   5. Añade índices y triggers de auditoría automática (updated_at).
--
-- RLS activo en toda la tabla. Corre en una sola transacción.
-- ============================================================

begin;

-- ============================================================
-- 1. Catálogo maestro de categorías de licencia en Colombia
-- ============================================================
create table if not exists public.categorias_licencia (
  id                  uuid          primary key default gen_random_uuid(),
  codigo              varchar(5)    not null unique, -- 'A1', 'A2', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3'
  nombre              varchar(120)  not null,
  servicio            varchar(20)   not null check (servicio in ('particular', 'publico')),
  es_apta_automovil   boolean       not null default false,
  descripcion         text,
  created_at          timestamptz   not null default now()
);

-- Semillas oficiales según Resolución 1500 de 2005 (Minitransporte)
insert into public.categorias_licencia (codigo, nombre, servicio, es_apta_automovil, descripcion)
values
  ('A1', 'Motocicletas hasta 125 cc', 'particular', false, 'Apropiada solo para motocicletas de bajo cilindraje'),
  ('A2', 'Motocicletas de más de 125 cc', 'particular', false, 'Motocicletas, motociclos y mototriciclos de cualquier cilindraje'),
  ('B1', 'Automóviles y camionetas particulares', 'particular', true, 'Automóviles, motocarros, camperos, camionetas y microbuses de servicio particular'),
  ('B2', 'Camiones y busetas particulares', 'particular', true, 'Camiones rígidos, busetas y buses de servicio particular'),
  ('B3', 'Vehículos articulados particulares', 'particular', true, 'Vehículos articulados de servicio particular'),
  ('C1', 'Automóviles y camionetas públicas', 'publico', true, 'Automóviles, camperos, camionetas y microbuses de servicio público'),
  ('C2', 'Camiones y busetas públicas', 'publico', true, 'Camiones rígidos, busetas y buses de servicio público'),
  ('C3', 'Vehículos articulados públicos', 'publico', true, 'Vehículos articulados de servicio público')
on conflict (codigo) do nothing;

-- ============================================================
-- 2. Tabla principal de Licencias de Conducción
-- ============================================================
create table if not exists public.licencias_conduccion (
  id                  uuid          primary key default gen_random_uuid(),
  conductor_id        uuid          not null unique references public.conductores(id) on delete cascade,
  numero_licencia     varchar(30)   not null,
  fecha_expedicion    date,
  fecha_vencimiento   date          not null,
  foto_frontal_url    text,
  foto_reverso_url    text,
  didit_session_id    varchar(100),
  estado              varchar(30)   not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  motivo_rechazo      text,
  created_at          timestamptz   not null default now(),
  updated_at          timestamptz   not null default now()
);

-- Unicidad de número de licencia para evitar que dos cuentas usen la misma licencia
create unique index if not exists licencias_numero_unique on public.licencias_conduccion (upper(numero_licencia));

-- Índice para búsquedas rápidas por conductor
create index if not exists idx_licencias_conductor_id on public.licencias_conduccion (conductor_id);

-- Trigger de actualización automática de updated_at
do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'licencias_conduccion_updated_at'
  ) then
    create trigger licencias_conduccion_updated_at
      before update on public.licencias_conduccion
      for each row execute function public.set_updated_at();
  end if;
end;
$$;

-- ============================================================
-- 3. Tabla intermedia de Categorías Autorizadas por Licencia
-- ============================================================
create table if not exists public.licencia_categorias_autorizadas (
  id                        uuid          primary key default gen_random_uuid(),
  licencia_id               uuid          not null references public.licencias_conduccion(id) on delete cascade,
  categoria_id              uuid          not null references public.categorias_licencia(id) on delete restrict,
  fecha_vigencia_categoria  date,
  created_at                timestamptz   not null default now(),
  constraint uq_licencia_categoria unique (licencia_id, categoria_id)
);

create index if not exists idx_lic_cat_licencia_id on public.licencia_categorias_autorizadas (licencia_id);
create index if not exists idx_lic_cat_categoria_id on public.licencia_categorias_autorizadas (categoria_id);

-- ============================================================
-- 4. Asegurar campos requeridos en la tabla conductores
-- ============================================================
alter table public.conductores
  add column if not exists vencimiento_licencia date,
  add column if not exists foto_licencia_url text,
  add column if not exists estado_verificacion varchar(30) default 'pendiente',
  add column if not exists estado_disponibilidad varchar(30) default 'bloqueado';

-- ============================================================
-- 5. Row Level Security (RLS)
-- ============================================================
alter table public.categorias_licencia enable row level security;
alter table public.licencias_conduccion enable row level security;
alter table public.licencia_categorias_autorizadas enable row level security;

-- Catálogo: lectura para usuarios autenticados
create policy categorias_licencia_select on public.categorias_licencia
  for select to authenticated
  using (true);

-- Licencia: el conductor solo puede consultar su propia licencia
create policy licencias_conduccion_select on public.licencias_conduccion
  for select to authenticated
  using (conductor_id = (select id from public.conductores where user_id = auth.uid()));

-- Licencia: el conductor solo puede actualizar su propia licencia
create policy licencias_conduccion_update on public.licencias_conduccion
  for update to authenticated
  using (conductor_id = (select id from public.conductores where user_id = auth.uid()))
  with check (conductor_id = (select id from public.conductores where user_id = auth.uid()));

-- Categorías autorizadas: lectura solo si pertenece al conductor autenticado
create policy lic_cat_select on public.licencia_categorias_autorizadas
  for select to authenticated
  using (licencia_id in (
    select id from public.licencias_conduccion
    where conductor_id = (select id from public.conductores where user_id = auth.uid())
  ));

commit;
