-- ============================================================
-- HU03 — Tarjeta de Propiedad Vehicular
--
-- Qué hace:
--   1. Crea la tabla vehiculos con los 24 campos requeridos
--      extraídos de la tarjeta de propiedad colombiana.
--   2. Establece claves foráneas hacia auth.users (user_id).
--   3. Activa RLS con políticas para soporte multivehículo:
--      un usuario puede registrar varios vehículos pero
--      solo puede ver/modificar los suyos propios.
--   4. Impide duplicados de placa a nivel de base de datos.
--
-- Nota: Los campos con asteriscos (******) en la tarjeta
-- serán almacenados como NULL por el parser del OCR.
--
-- RLS activo en toda la tabla. Corre en una sola transacción.
-- ============================================================

begin;

-- ============================================================
-- 1. Tabla principal de vehículos
-- ============================================================
create table public.vehiculos (
  id                    uuid          primary key default gen_random_uuid(),
  user_id               uuid          not null references auth.users(id) on delete cascade,

  -- Campos críticos (obligatorios, validación estricta)
  placa                 varchar(7)    not null,
  numero_motor          varchar(50),
  chasis                varchar(50),
  vin                   varchar(17),
  licencia_transito     varchar(30),
  cedula_propietario    varchar(20),

  -- Identificación del vehículo
  marca                 varchar(60),
  linea                 varchar(80),
  modelo                integer,
  cilindraje            varchar(20),
  color                 varchar(40),
  clase_vehiculo        varchar(40),
  tipo_carroceria       varchar(40),
  combustible           varchar(30),
  servicio              varchar(30),

  -- Capacidades
  capacidad_pasajeros   integer,
  capacidad_carga       varchar(20),
  numero_ejes           integer,

  -- Propietario (tal como aparece en la tarjeta)
  propietario_nombres   varchar(120),

  -- Datos de expedición del documento
  fecha_expedicion      varchar(20),
  fecha_matricula       varchar(20),
  autoridad_transito    varchar(120),
  declaracion_importacion varchar(40),
  restricciones         text,

  -- Control
  created_at            timestamptz   not null default now(),
  updated_at            timestamptz   not null default now()
);

-- ============================================================
-- 2. Restricciones y validaciones a nivel de BD
-- ============================================================

-- Placa única (no puede existir el mismo vehículo en dos cuentas)
create unique index vehiculos_placa_unique on public.vehiculos (upper(placa));

-- Formato de placa colombiana:
--   Carro: 3 letras + 3 dígitos  → ABC123
--   Moto:  3 letras + 2 dígitos + 1 letra → ABC12D
alter table public.vehiculos
  add constraint vehiculos_placa_formato check (
    upper(placa) ~ '^[A-Z]{3}[0-9]{3}$'    -- Carro
    or upper(placa) ~ '^[A-Z]{3}[0-9]{2}[A-Z]$' -- Moto
  );

-- VIN: 17 caracteres alfanuméricos (excluye I, O, Q por estándar ISO 3779)
alter table public.vehiculos
  add constraint vehiculos_vin_formato check (
    vin is null
    or upper(vin) ~ '^[A-HJ-NPR-Z0-9]{17}$'
  );

-- Modelo: año razonable entre 1900 y el año actual + 2 (modelos futuros)
alter table public.vehiculos
  add constraint vehiculos_modelo_rango check (
    modelo is null
    or (modelo >= 1900 and modelo <= extract(year from now()) + 2)
  );

-- ============================================================
-- 3. Índices adicionales para consultas frecuentes
-- ============================================================
create index vehiculos_user_id_idx on public.vehiculos (user_id);
create index vehiculos_cedula_propietario_idx on public.vehiculos (cedula_propietario);

-- ============================================================
-- 4. Trigger para actualizar updated_at automáticamente
-- ============================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Solo crear el trigger si no existe ya de una migración previa
do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'vehiculos_updated_at'
  ) then
    create trigger vehiculos_updated_at
      before update on public.vehiculos
      for each row execute function public.set_updated_at();
  end if;
end;
$$;

-- ============================================================
-- 5. Row Level Security (RLS)
-- ============================================================
alter table public.vehiculos enable row level security;

-- El usuario solo puede VER sus propios vehículos
create policy vehiculos_select on public.vehiculos
  for select to authenticated
  using (user_id = auth.uid());

-- El usuario solo puede INSERTAR vehículos bajo su propio user_id
create policy vehiculos_insert on public.vehiculos
  for insert to authenticated
  with check (user_id = auth.uid());

-- El usuario solo puede ACTUALIZAR sus propios vehículos
create policy vehiculos_update on public.vehiculos
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- El usuario solo puede ELIMINAR sus propios vehículos
create policy vehiculos_delete on public.vehiculos
  for delete to authenticated
  using (user_id = auth.uid());

commit;
