-- ============================================================
-- HU41 — Gestión de Nómina Mensual de Conductores, Liquidación a Lavaderos y Cuentas Bancarias
--
-- 1. Soporte de salario base en public.conductores:
--    - salario_base_mensual: salario mensual pactado para nómina de planta (default 1,300,000 COP).
-- 2. Tabla public.nominas_conductores:
--    - Historial de dispersión de nómina mensual por conductor activo.
--    - periodo: 'YYYY-MM'
--    - estado: 'pendiente' | 'pagado'
--    - Comprobante y fecha de dispersión empresarial.
-- 3. Estado de verificación de datos bancarios:
--    - Asegura soporte para 'rechazado' en public.estado_verificacion_bancaria si no existiera.
-- ============================================================

begin;

-- 1. Añadir salario base mensual en conductores
alter table public.conductores 
  add column if not exists salario_base_mensual numeric(12, 2) not null default 1300000.00 check (salario_base_mensual >= 0);

-- 2. Añadir campos de auditoría forense para aprobación/rechazo en public.datos_bancarios
alter table public.datos_bancarios
  add column if not exists verificado_por uuid null references auth.users(id),
  add column if not exists verificado_at timestamptz null;

-- 3. Asegurar estado 'rechazado' en enum estado_verificacion_bancaria si aplica
do $$
begin
  if not exists (
    select 1 from pg_enum 
    where enumtypid = 'public.estado_verificacion_bancaria'::regtype 
      and enumlabel = 'rechazado'
  ) then
    alter type public.estado_verificacion_bancaria add value 'rechazado';
  end if;
exception
  when undefined_object then
    -- Si no es un enum nativo sino un check o no existe, continuar
    null;
end $$;

-- 3. Tabla de histórico de nóminas mensuales de conductores
create table if not exists public.nominas_conductores (
  id uuid primary key default gen_random_uuid(),
  conductor_id uuid not null references public.conductores(id) on delete cascade,
  periodo varchar(7) not null, -- 'YYYY-MM', ej: '2026-11'
  salario_base numeric(12, 2) not null check (salario_base >= 0),
  bonificaciones numeric(12, 2) not null default 0.00 check (bonificaciones >= 0),
  deducciones numeric(12, 2) not null default 0.00 check (deducciones >= 0),
  total_neto numeric(12, 2) not null check (total_neto >= 0),
  
  -- Snapshot de datos bancarios al momento de dispersar
  banco varchar(80) not null,
  tipo_cuenta varchar(40) not null,
  numero_cuenta_mascara varchar(10) not null,
  
  estado varchar(20) not null default 'pendiente' check (estado in ('pendiente', 'pagado')),
  comprobante_referencia text null,
  fecha_pago timestamptz null,
  admin_id uuid null references auth.users(id),
  
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_nomina_conductor_periodo unique (conductor_id, periodo)
);

create index if not exists idx_nominas_periodo on public.nominas_conductores(periodo);
create index if not exists idx_nominas_conductor on public.nominas_conductores(conductor_id);
create index if not exists idx_nominas_estado on public.nominas_conductores(estado);

-- 4. Habilitar RLS en nominas_conductores
alter table public.nominas_conductores enable row level security;

drop policy if exists "nominas_select_admin" on public.nominas_conductores;
drop policy if exists "nominas_all_admin" on public.nominas_conductores;
drop policy if exists "nominas_select_conductor" on public.nominas_conductores;

-- Administrador: control total
create policy "nominas_all_admin"
  on public.nominas_conductores
  for all
  to authenticated
  using (
    coalesce(public.es_admin(), false)
  )
  with check (
    coalesce(public.es_admin(), false)
  );

-- Conductor: consulta de sus propios desprendibles
create policy "nominas_select_conductor"
  on public.nominas_conductores
  for select
  to authenticated
  using (
    exists (
      select 1 from public.conductores c
      where c.id = nominas_conductores.conductor_id
        and c.user_id = auth.uid()
    )
  );

commit;

-- ============================================================
-- REVERSIÓN (DOWN):
-- En caso de requerir revertir esta migración, ejecutar:
--
-- begin;
-- drop table if exists public.nominas_conductores cascade;
-- alter table public.datos_bancarios 
--   drop column if exists verificado_por,
--   drop column if exists verificado_at;
-- alter table public.conductores 
--   drop column if exists salario_base_mensual;
-- 
-- -- Reversión limpia del valor 'rechazado' en public.estado_verificacion_bancaria:
-- create type public.estado_verificacion_bancaria_antiguo as enum ('sin_registrar', 'pendiente', 'aprobado');
-- update public.datos_bancarios set estado_verificacion = 'pendiente' where estado_verificacion::text = 'rechazado';
-- alter table public.datos_bancarios alter column estado_verificacion type public.estado_verificacion_bancaria_antiguo 
--   using estado_verificacion::text::public.estado_verificacion_bancaria_antiguo;
-- drop type public.estado_verificacion_bancaria;
-- alter type public.estado_verificacion_bancaria_antiguo rename to estado_verificacion_bancaria;
-- commit;
-- ============================================================


