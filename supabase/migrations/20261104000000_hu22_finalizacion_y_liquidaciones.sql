-- ============================================================
-- HU22 — Confirmación de Entrega, Finalización y Acreditación de Saldos
--
-- 1. Tabla public.liquidaciones_servicio:
--    - servicio_id: FK única hacia public.servicios(id).
--    - monto_total: valor total del servicio pagado por adelantado.
--    - Comisiones y saldos netos tentativos:
--        * comision_admin: 35.00%
--        * monto_neto_lavadero: 40.00% (estado 'pendiente' para nómina HU41)
--        * monto_neto_conductor: 25.00% (estado 'pendiente' para nómina HU41)
-- 2. Habilitación de RLS en public.liquidaciones_servicio con permisos para
--    service_role, administradores y participantes (conductor / lavadero).
-- 3. Columnas de auditoría en public.servicios para fecha y coordenadas de entrega real.
-- 4. Matriz de transiciones: asegura permiso para que conductor/sistema finalicen desde vehiculo_entregado.
-- ============================================================

begin;

-- 1. Tabla liquidaciones_servicio
create table if not exists public.liquidaciones_servicio (
  id uuid primary key default gen_random_uuid(),
  servicio_id uuid not null references public.servicios(id) on delete cascade,
  monto_total numeric(12, 2) not null check (monto_total >= 0),
  
  -- Comisión Plataforma / Administrador (Tentativo: 35%)
  porcentaje_comision_admin numeric(5, 2) not null default 35.00,
  monto_comision_admin numeric(12, 2) not null check (monto_comision_admin >= 0),
  
  -- Liquidación Lavadero (Tentativo: 40%)
  lavadero_id uuid not null references public.lavaderos(id),
  porcentaje_lavadero numeric(5, 2) not null default 40.00,
  monto_neto_lavadero numeric(12, 2) not null check (monto_neto_lavadero >= 0),
  estado_pago_lavadero text not null default 'pendiente' check (estado_pago_lavadero in ('pendiente', 'liquidado')),
  
  -- Liquidación Conductor (Tentativo: 25%)
  conductor_id uuid not null references public.conductores(id),
  porcentaje_conductor numeric(5, 2) not null default 25.00,
  monto_neto_conductor numeric(12, 2) not null check (monto_neto_conductor >= 0),
  estado_pago_conductor text not null default 'pendiente' check (estado_pago_conductor in ('pendiente', 'liquidado')),
  
  liquidado_at timestamptz null,
  periodo_nomina text null, -- Periodo asignado durante la liquidación en HU41 (ej: '2026-11-Q1')
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_liquidacion_servicio unique (servicio_id)
);

-- Índices de consulta para Nómina (HU41)
create index if not exists idx_liquidaciones_conductor_estado 
  on public.liquidaciones_servicio(conductor_id, estado_pago_conductor);

create index if not exists idx_liquidaciones_lavadero_estado 
  on public.liquidaciones_servicio(lavadero_id, estado_pago_lavadero);

create index if not exists idx_liquidaciones_created 
  on public.liquidaciones_servicio(created_at asc);

-- 2. Habilitar RLS y políticas
alter table public.liquidaciones_servicio enable row level security;

drop policy if exists "liquidaciones_select_admin" on public.liquidaciones_servicio;
drop policy if exists "liquidaciones_update_admin" on public.liquidaciones_servicio;
drop policy if exists "liquidaciones_select_conductor" on public.liquidaciones_servicio;
drop policy if exists "liquidaciones_select_lavadero" on public.liquidaciones_servicio;

-- Administrador puede consultar y actualizar todo (para HU41)
create policy "liquidaciones_select_admin"
  on public.liquidaciones_servicio
  for select
  to authenticated
  using (
    coalesce(public.es_admin(), false)
  );

create policy "liquidaciones_update_admin"
  on public.liquidaciones_servicio
  for update
  to authenticated
  using (
    coalesce(public.es_admin(), false)
  )
  with check (
    coalesce(public.es_admin(), false)
  );

-- Conductor puede consultar sus propias liquidaciones
create policy "liquidaciones_select_conductor"
  on public.liquidaciones_servicio
  for select
  to authenticated
  using (
    exists (
      select 1 from public.conductores c
      where c.id = liquidaciones_servicio.conductor_id
        and c.user_id = auth.uid()
    )
  );

-- Lavadero puede consultar sus propias liquidaciones
create policy "liquidaciones_select_lavadero"
  on public.liquidaciones_servicio
  for select
  to authenticated
  using (
    exists (
      select 1 from public.lavaderos l
      where l.id = liquidaciones_servicio.lavadero_id
        and l.usuario_id = auth.uid()
    )
  );

-- 3. Columnas de auditoría de entrega en public.servicios
alter table public.servicios
  add column if not exists finalizado_at timestamptz null,
  add column if not exists latitud_entrega_real numeric null,
  add column if not exists longitud_entrega_real numeric null;

-- 4. Matriz de transiciones:
-- La transición ('vehiculo_entregado' -> 'servicio_finalizado', rol: 'sistema')
-- ya se encuentra garantizada desde la migración original de la HU09 (20261007130100_hu09_b_transicion.sql).
-- El conductor transiciona hasta 'vehiculo_entregado' y la finalización la efectúa el backend como rol 'sistema'.


-- 5. Backfill retroactivo para servicios finalizados antes de HU22 (con salvaguardas FK)
insert into public.liquidaciones_servicio (
  servicio_id,
  monto_total,
  porcentaje_comision_admin,
  monto_comision_admin,
  lavadero_id,
  porcentaje_lavadero,
  monto_neto_lavadero,
  estado_pago_lavadero,
  conductor_id,
  porcentaje_conductor,
  monto_neto_conductor,
  estado_pago_conductor
)
select 
  s.id as servicio_id,
  coalesce(s.precio, 0) as monto_total,
  35.00,
  round(coalesce(s.precio, 0) * 0.35, 2),
  s.lavadero_id,
  40.00,
  round(coalesce(s.precio, 0) * 0.40, 2),
  'pendiente',
  s.conductor_id,
  25.00,
  round(coalesce(s.precio, 0) - round(coalesce(s.precio, 0) * 0.35, 2) - round(coalesce(s.precio, 0) * 0.40, 2), 2),
  'pendiente'
from public.servicios s
where s.estado = 'servicio_finalizado'
  and s.conductor_id is not null
  and s.lavadero_id is not null
  and exists (select 1 from public.conductores c where c.id = s.conductor_id)
  and exists (select 1 from public.lavaderos l where l.id = s.lavadero_id)
on conflict (servicio_id) do nothing;

commit;

