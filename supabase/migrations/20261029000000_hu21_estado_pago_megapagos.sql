-- ==============================================================================
-- HU21: Selección de Método de Pago y Pasarela Megapagos (PSE y Bre-B)
-- 
-- 1. Modifica la tabla public.servicios agregando estado_pago con 4 estados:
--    'pendiente', 'pagado', 'fallido', 'reembolsado'.
-- 2. Modifica la tabla existente public.pagos para garantizar los 4 estados exactos
--    y las columnas necesarias para la integración con Megapagos.
-- 3. Crea índices para el cron de asignación.
-- 4. Define políticas RLS para lectura propia del cliente y bloqueo de mutación directa.
-- ==============================================================================

do $$
begin
  -- 1. Asegurar la tabla public.pagos si no existe
  create table if not exists public.pagos (
    id uuid primary key default gen_random_uuid(),
    servicio_id uuid not null references public.servicios(id) on delete cascade,
    concepto varchar(50) not null default 'servicio',
    monto numeric(12, 2) not null check (monto >= 0),
    estado varchar(30) not null default 'pendiente',
    pasarela varchar(50) not null default 'megapagos',
    metodo_pago varchar(30) default 'pse',
    referencia_pasarela text,
    transaccion_id text,
    payload_respuesta jsonb,
    requiere_factura boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  );
end $$;

-- 2. Modificaciones en public.servicios
alter table public.servicios
  add column if not exists estado_pago varchar(30) not null default 'pendiente';

-- Normalizar datos existentes si los hubiera
update public.servicios
   set estado_pago = 'pagado'
 where estado not in ('solicitado', 'cancelado') and estado_pago = 'pendiente';

-- Aplicar restricción de 4 estados en servicios
alter table public.servicios drop constraint if exists servicios_estado_pago_check;
alter table public.servicios
  add constraint servicios_estado_pago_check
  check (estado_pago in ('pendiente', 'pagado', 'fallido', 'reembolsado'));

-- Índice compuesto para el cron de asignación (filtro: estado = 'solicitado' and estado_pago = 'pagado')
create index if not exists idx_servicios_asignacion_pago
  on public.servicios(estado, estado_pago, fecha_hora_recogida)
  where estado = 'solicitado';

-- 3. Modificaciones en la tabla existente public.pagos
-- Asegurar columnas si la tabla ya existía
alter table public.pagos
  add column if not exists metodo_pago varchar(30) default 'pse',
  add column if not exists transaccion_id text,
  add column if not exists payload_respuesta jsonb,
  add column if not exists pasarela varchar(50) not null default 'megapagos';

-- Convertir columna estado a varchar(30) en caso de que fuera de tipo enum previamente
do $$
begin
  alter table public.pagos alter column estado drop default;
  alter table public.pagos alter column estado type varchar(30) using estado::text;
  alter table public.pagos alter column estado set default 'pendiente';
exception
  when others then null;
end $$;

-- Normalizar estados antiguos usando casting seguro a text
update public.pagos set estado = 'pagado' where estado::text in ('aprobado', 'completado');
update public.pagos set estado = 'fallido' where estado::text in ('rechazado', 'rechazada');
update public.pagos set estado = 'pendiente' where estado::text not in ('pendiente', 'pagado', 'fallido', 'reembolsado');

-- Aplicar restricción de 4 estados exactos en pagos
alter table public.pagos drop constraint if exists pagos_estado_check;
alter table public.pagos
  add constraint pagos_estado_check
  check (estado in ('pendiente', 'pagado', 'fallido', 'reembolsado'));

-- Índice por servicio y transacción
create index if not exists idx_pagos_servicio_id on public.pagos(servicio_id);
create index if not exists idx_pagos_transaccion_id on public.pagos(transaccion_id) where transaccion_id is not null;

-- 4. Seguridad RLS
alter table public.pagos enable row level security;

-- Política de lectura para el cliente dueño del servicio
drop policy if exists "pagos_cliente_select" on public.pagos;
create policy "pagos_cliente_select" on public.pagos
  for select using (
    exists (
      select 1 from public.servicios s
      join public.clientes c on c.id = s.cliente_id
      where s.id = pagos.servicio_id
        and c.user_id = auth.uid()
    )
  );

-- Política de lectura para administradores
drop policy if exists "pagos_admin_select" on public.pagos;
create policy "pagos_admin_select" on public.pagos
  for select using (
    (select public.es_admin())
  );

-- Los INSERT / UPDATE / DELETE en pagos solo pueden ser realizados por el backend con service_role
-- (No se crean políticas para insert/update/delete de clientes, garantizando la inmutabilidad desde frontend).
