-- ================================================================================================
-- HU42: Solicitudes de devolución por cancelación anticipada o tardía
--
-- Fecha: 2026-11-06
-- Cambios:
--   1. Agrega columna porcentaje_penalizacion_tardia a public.parametros_cancelacion (default 15.00%).
--      Configurable por la administración directamente en BD o vía panel sin tocar código.
--   2. Modifica el constraint de rol en public.datos_bancarios para permitir 'cliente'.
--   3. Crea secuencia y función generadora del número de radicado (DEV-YYYYMMDD-XXXXX).
--   4. Crea tabla public.solicitudes_devolucion con RLS, cifrado y claves foráneas.
--
-- Reversión: specs/HU42-devolucion-cancelacion/sql/reversa.sql
-- ================================================================================================

begin;

-- 1. Porcentaje de penalización tardía configurable en parametros_cancelacion
do $$
begin
  if to_regclass('public.parametros_cancelacion') is not null then
    if not exists (
      select 1 from information_schema.columns
       where table_schema = 'public'
         and table_name = 'parametros_cancelacion'
         and column_name = 'porcentaje_penalizacion_tardia'
    ) then
      alter table public.parametros_cancelacion
        add column porcentaje_penalizacion_tardia numeric(5,2) not null default 15.00
        check (porcentaje_penalizacion_tardia >= 0.00 and porcentaje_penalizacion_tardia <= 100.00);

      comment on column public.parametros_cancelacion.porcentaje_penalizacion_tardia is
        'Porcentaje de penalización sobre el monto pagado para cancelaciones tardías (<= umbral_minutos). Configurable por administración.';
    end if;
  end if;
end $$;

-- 2. Permitir rol 'cliente' en public.datos_bancarios
do $$
declare
  v_con text;
begin
  if to_regclass('public.datos_bancarios') is not null then
    select conname into v_con
      from pg_constraint
     where conrelid = 'public.datos_bancarios'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) like '%rol%conductor%lavadero%';

    if v_con is not null then
      execute format('alter table public.datos_bancarios drop constraint %I', v_con);
    end if;

    if not exists (
      select 1 from pg_constraint
       where conrelid = 'public.datos_bancarios'::regclass
         and conname = 'datos_bancarios_rol_check'
    ) then
      alter table public.datos_bancarios
        add constraint datos_bancarios_rol_check
        check (rol in ('conductor', 'lavadero', 'cliente'));
    end if;
  end if;
end $$;

-- 3. Secuencia y generador de número de radicado
create sequence if not exists public.secuencia_radicado_devolucion start 1;

create or replace function public.generar_radicado_devolucion()
returns text
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_seq integer;
  v_fecha text;
begin
  v_seq := nextval('public.secuencia_radicado_devolucion');
  v_fecha := to_char(now() at time zone 'America/Bogota', 'YYYYMMDD');
  return 'DEV-' || v_fecha || '-' || lpad(v_seq::text, 5, '0');
end;
$$;

revoke all on function public.generar_radicado_devolucion() from public, anon;
grant execute on function public.generar_radicado_devolucion() to authenticated, service_role;

-- 4. Crear tabla public.solicitudes_devolucion
create table if not exists public.solicitudes_devolucion (
  id uuid primary key default gen_random_uuid(),
  radicado varchar(30) not null unique default public.generar_radicado_devolucion(),
  servicio_id uuid not null unique references public.servicios(id) on delete restrict,
  cliente_id uuid not null references public.clientes(id) on delete restrict,
  usuario_id uuid not null references auth.users(id) on delete restrict,
  
  -- Desglose económico en el momento exacto de radicar
  monto_pagado numeric not null check (monto_pagado > 0),
  es_cancelacion_tardia boolean not null default false,
  porcentaje_penalizacion numeric(5,2) not null check (porcentaje_penalizacion >= 0.00 and porcentaje_penalizacion <= 100.00),
  monto_penalizacion numeric not null default 0.00 check (monto_penalizacion >= 0.00),
  monto_a_devolver numeric not null check (monto_a_devolver >= 0.00),
  motivo_cancelacion text null,

  -- Datos de la cuenta bancaria para dispersión (Número cifrado AES-256-GCM)
  titular_nombre varchar(150) not null,
  tipo_documento varchar(10) not null check (tipo_documento in ('CC', 'CE', 'NIT', 'PP', 'PEP')),
  numero_documento varchar(30) not null,
  banco varchar(80) not null,
  tipo_cuenta varchar(40) not null check (tipo_cuenta in ('Ahorros', 'Corriente', 'Deposito_Bajo_Monto')),
  numero_cuenta_enc text not null,
  numero_cuenta_mascara varchar(10) not null,
  correo_notificacion varchar(120) not null,

  -- Ciclo de vida y auditoría para gestión administrativa (HU41)
  estado varchar(30) not null default 'pendiente'
    check (estado in ('pendiente', 'en_proceso', 'reembolsado', 'rechazado')),
  motivo_rechazo text null,
  referencia_transferencia varchar(100) null,
  comprobante_url text null,
  gestionado_por uuid references auth.users(id),
  gestionado_at timestamptz null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Índices de consulta rápida y auditoría
create index if not exists idx_solicitudes_dev_estado on public.solicitudes_devolucion(estado);
create index if not exists idx_solicitudes_dev_cliente on public.solicitudes_devolucion(cliente_id);
create index if not exists idx_solicitudes_dev_servicio on public.solicitudes_devolucion(servicio_id);
create index if not exists idx_solicitudes_dev_created on public.solicitudes_devolucion(created_at desc);

-- Políticas RLS
alter table public.solicitudes_devolucion enable row level security;

drop policy if exists "solicitudes_devolucion_select_cliente" on public.solicitudes_devolucion;
create policy "solicitudes_devolucion_select_cliente"
  on public.solicitudes_devolucion
  for select
  using (
    auth.uid() is not null and auth.uid() = usuario_id
  );

drop policy if exists "solicitudes_devolucion_admin_all" on public.solicitudes_devolucion;
create policy "solicitudes_devolucion_admin_all"
  on public.solicitudes_devolucion
  for all
  using (
    coalesce(public.es_admin(), false)
  );

grant select on public.solicitudes_devolucion to authenticated;
grant all on public.solicitudes_devolucion to service_role;

commit;

