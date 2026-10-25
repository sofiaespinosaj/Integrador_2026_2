-- ============================================================
-- HU40 — Registro de Información Bancaria para Dispersión de Nómina
--
-- 1. Tabla public.datos_bancarios:
--    - usuario_id: FK hacia auth.users(id) con relación 1:1 única.
--    - rol: 'conductor' | 'lavadero'.
--    - titular_nombre, tipo_documento, numero_documento: datos de identidad bancaria.
--    - banco, tipo_cuenta: entidad y modalidad de cuenta en Colombia.
--    - numero_cuenta_enc: número de cuenta encriptado con AES-256-GCM (servidor).
--    - numero_cuenta_mascara: últimos 4 dígitos visibles (ej: '••••1234').
--    - correo_notificacion: email para comprobante de liquidación.
--    - certificacion_bancaria_path: ruta del archivo en bucket privado.
--    - estado_verificacion: 'sin_registrar', 'pendiente', 'aprobado'.
-- 2. Habilitación de RLS con políticas por usuario autenticado y rol admin.
-- 3. Creación y configuración del bucket privado 'certificaciones-bancarias' en Supabase Storage.
--
-- REVERSIÓN (DOWN):
-- drop trigger if exists tr_candado_bancario_lavaderos on public.lavaderos;
-- drop function if exists public.validar_candado_bancario_lavadero() cascade;
-- drop trigger if exists tr_candado_bancario_conductores on public.conductores;
-- drop function if exists public.validar_candado_bancario_conductor() cascade;
-- drop table if exists public.datos_bancarios cascade;
-- drop function if exists public.proteger_estado_verificacion_bancaria() cascade;
-- drop type if exists public.estado_verificacion_bancaria cascade;
-- ============================================================

begin;

-- 1. Crear tipo enum para los 3 estados oficiales de verificación bancaria
do $$
begin
  if not exists (select 1 from pg_type where typname = 'estado_verificacion_bancaria') then
    create type public.estado_verificacion_bancaria as enum ('sin_registrar', 'pendiente', 'aprobado');
  end if;
end $$;

-- 2. Crear tabla public.datos_bancarios
create table if not exists public.datos_bancarios (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  rol varchar(20) not null check (rol in ('conductor', 'lavadero')),
  titular_nombre varchar(150) not null,
  tipo_documento varchar(10) not null check (tipo_documento in ('CC', 'CE', 'NIT', 'PP', 'PEP')),
  numero_documento varchar(30) not null,
  banco varchar(80) not null,
  tipo_cuenta varchar(40) not null check (tipo_cuenta in ('Ahorros', 'Corriente', 'Deposito_Bajo_Monto')),
  numero_cuenta_enc text not null,
  numero_cuenta_mascara varchar(10) not null,
  correo_notificacion varchar(120) not null,
  certificacion_bancaria_path text null,
  estado_verificacion public.estado_verificacion_bancaria not null default 'pendiente'::public.estado_verificacion_bancaria,
  motivo_rechazo text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_datos_bancarios_usuario unique (usuario_id)
);

-- Índices de consulta rápida
create index if not exists idx_datos_bancarios_usuario_id on public.datos_bancarios(usuario_id);
create index if not exists idx_datos_bancarios_rol on public.datos_bancarios(rol);

-- 2. Habilitar y configurar RLS
alter table public.datos_bancarios enable row level security;

drop policy if exists "datos_bancarios_select_propio" on public.datos_bancarios;
drop policy if exists "datos_bancarios_insert_propio" on public.datos_bancarios;
drop policy if exists "datos_bancarios_update_propio" on public.datos_bancarios;

-- Lectura: el propio usuario autenticado o administradores
create policy "datos_bancarios_select_propio"
  on public.datos_bancarios
  for select
  using (
    (auth.uid() is not null and auth.uid() = usuario_id)
    or (select coalesce(public.es_admin(), false))
  );

-- Trigger de seguridad para impedir que un usuario altere estado_verificacion o motivo_rechazo directamente
create or replace function public.proteger_estado_verificacion_bancaria()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if (TG_OP = 'UPDATE') then
    if (
      NEW.estado_verificacion is distinct from OLD.estado_verificacion
      or NEW.motivo_rechazo is distinct from OLD.motivo_rechazo
    ) then
      if (
        auth.uid() is not null 
        and coalesce(auth.role(), '') <> 'service_role' 
        and not coalesce(public.es_admin(), false)
      ) then
        raise exception 'No tienes permisos para modificar el estado de verificación bancaria o motivo de rechazo.';
      end if;
    end if;
  end if;

  if (TG_OP = 'INSERT') then
    if (NEW.estado_verificacion <> 'pendiente'::public.estado_verificacion_bancaria) then
      if (
        auth.uid() is not null 
        and coalesce(auth.role(), '') <> 'service_role' 
        and not coalesce(public.es_admin(), false)
      ) then
        NEW.estado_verificacion := 'pendiente'::public.estado_verificacion_bancaria;
      end if;
    end if;
  end if;

  return NEW;
end;
$$;

drop trigger if exists tr_proteger_estado_verificacion_bancaria on public.datos_bancarios;
create trigger tr_proteger_estado_verificacion_bancaria
  before insert or update on public.datos_bancarios
  for each row
  execute function public.proteger_estado_verificacion_bancaria();

-- Inserción y actualización directas vía Supabase REST: reservadas para administradores
-- Los usuarios regulares (conductor y lavadero) realizan sus cambios a través del backend NestJS (service_role),
-- el cual aplica cifrado AES-256-GCM, validación antifraude contra perfil y limitación de tasa (rate limiting).
drop policy if exists "datos_bancarios_insert_propio" on public.datos_bancarios;
drop policy if exists "datos_bancarios_update_propio" on public.datos_bancarios;
drop policy if exists "datos_bancarios_insert_admin" on public.datos_bancarios;
drop policy if exists "datos_bancarios_update_admin" on public.datos_bancarios;

create policy "datos_bancarios_insert_admin"
  on public.datos_bancarios
  for insert
  to authenticated
  with check (
    coalesce(public.es_admin(), false)
  );

create policy "datos_bancarios_update_admin"
  on public.datos_bancarios
  for update
  to authenticated
  using (
    coalesce(public.es_admin(), false)
  )
  with check (
    coalesce(public.es_admin(), false)
  );

-- 3. Crear bucket privado 'certificaciones-bancarias' en Supabase Storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'certificaciones-bancarias',
  'certificaciones-bancarias',
  false,
  5242880,
  array['application/pdf', 'image/jpeg', 'image/png']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png'];

-- 4. Habilitar Supabase Realtime para la tabla datos_bancarios
alter table public.datos_bancarios replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables 
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'datos_bancarios'
    ) then
      alter publication supabase_realtime add table public.datos_bancarios;
    end if;
  end if;
end $$;

-- 5. Políticas de seguridad en storage.objects para el bucket 'certificaciones-bancarias'
drop policy if exists "certificaciones_storage_select_propio" on storage.objects;
create policy "certificaciones_storage_select_propio"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'certificaciones-bancarias'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or coalesce(public.es_admin(), false)
    )
  );

-- Revocar inserción directa vía API de storage a clientes.
-- La subida de certificados debe realizarse exclusivamente a través del endpoint de NestJS
-- (con service_role), el cual valida tamaño, magic bytes y resetea automáticamente el estado a 'pendiente'.
drop policy if exists "certificaciones_storage_insert_propio" on storage.objects;

-- 6. Candado en base de datos para activación de lavaderos
create or replace function public.validar_candado_bancario_lavadero()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Bypass para service_role o procesos internos sin sesión de usuario (webhooks, migraciones)
  if (
    auth.uid() is null
    or coalesce(auth.role(), '') = 'service_role'
    or coalesce((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '') = 'service_role'
  ) then
    return NEW;
  end if;

  if (NEW.estado = 'activo' or NEW.visible_en_catalogo = true) then
    if not exists (
      select 1 from public.datos_bancarios
      where usuario_id = NEW.usuario_id
        and estado_verificacion = 'aprobado'
        and certificacion_bancaria_path is not null
    ) then
      raise exception 'No se puede activar el lavadero en la plataforma sin contar con información bancaria y certificación aprobadas.';
    end if;
  end if;
  return NEW;
end;
$$;

drop trigger if exists tr_candado_bancario_lavaderos on public.lavaderos;
create trigger tr_candado_bancario_lavaderos
  before insert or update of estado, visible_en_catalogo on public.lavaderos
  for each row
  execute function public.validar_candado_bancario_lavadero();

-- 7. Candado en base de datos para disponibilidad de conductores
create or replace function public.validar_candado_bancario_conductor()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Bypass para service_role o procesos internos sin sesión de usuario (webhooks, migraciones)
  if (
    auth.uid() is null
    or coalesce(auth.role(), '') = 'service_role'
    or coalesce((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '') = 'service_role'
  ) then
    return NEW;
  end if;

  if (NEW.estado_disponibilidad = 'disponible') then
    if not exists (
      select 1 from public.datos_bancarios
      where usuario_id = NEW.user_id
        and estado_verificacion = 'aprobado'
        and certificacion_bancaria_path is not null
    ) then
      raise exception 'No puedes ponerte en disponibilidad sin contar con información bancaria y certificación aprobadas.';
    end if;
  end if;
  return NEW;
end;
$$;

drop trigger if exists tr_candado_bancario_conductores on public.conductores;
create trigger tr_candado_bancario_conductores
  before insert or update of estado_disponibilidad on public.conductores
  for each row
  execute function public.validar_candado_bancario_conductor();

-- 8. Limpieza: Si el trigger de storage fue creado previamente, eliminarlo para evitar error 42501
-- (Direct deletion from storage tables is not allowed; la limpieza se realiza vía Storage API)
drop trigger if exists tr_limpiar_certificacion_bancaria_storage on public.datos_bancarios;
drop function if exists public.limpiar_certificacion_bancaria_storage() cascade;

commit;
