-- ============================================================
-- HU24 & HU40 — Soporte de Información Bancaria para Lavaderos Institucionales
-- Permite que lavaderos creados bajo control administrativo (usuario_id = NULL)
-- tengan su información bancaria registrada y aprobada para dispersión de pagos.
-- ============================================================

begin;

-- 1. Agregar columna lavadero_id a la tabla datos_bancarios
alter table public.datos_bancarios 
  add column if not exists lavadero_id uuid references public.lavaderos(id) on delete cascade;

-- 2. Hacer usuario_id nullable para permitir cuentas bancarias institucionales vinculadas por lavadero_id
alter table public.datos_bancarios 
  alter column usuario_id drop not null;

-- 3. Índices y restricción única para lavadero_id
create index if not exists idx_datos_bancarios_lavadero_id on public.datos_bancarios(lavadero_id);
alter table public.datos_bancarios drop constraint if exists uq_datos_bancarios_lavadero;
drop index if exists public.uq_datos_bancarios_lavadero;
alter table public.datos_bancarios add constraint uq_datos_bancarios_lavadero unique (lavadero_id);

-- 4. Actualizar trigger del candado operativo para validar usuario_id o lavadero_id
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
      where (
        (NEW.usuario_id is not null and usuario_id = NEW.usuario_id and certificacion_bancaria_path is not null)
        or (NEW.usuario_id is null and lavadero_id = NEW.id)
      )
        and estado_verificacion = 'aprobado'
    ) then
      raise exception 'No se puede activar el lavadero en la plataforma sin contar con información bancaria aprobada.';
    end if;
  end if;
  return NEW;
end;
$$;

commit;

-- ============================================================
-- SCRIPT DE REVERSIÓN (DOWN):
-- begin;
-- -- 1. Restaurar función original de HU40 (exige certificación bancaria para lavaderos con usuario_id)
-- create or replace function public.validar_candado_bancario_lavadero()
-- returns trigger
-- language plpgsql
-- security definer
-- set search_path = public, pg_temp
-- as $$
-- begin
--   if (
--     auth.uid() is null
--     or coalesce(auth.role(), '') = 'service_role'
--     or coalesce((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '') = 'service_role'
--   ) then
--     return NEW;
--   end if;
--
--   if (NEW.estado = 'activo' or NEW.visible_en_catalogo = true) then
--     if not exists (
--       select 1 from public.datos_bancarios
--       where usuario_id = NEW.usuario_id
--         and estado_verificacion = 'aprobado'
--         and certificacion_bancaria_path is not null
--     ) then
--       raise exception 'No se puede activar el lavadero en la plataforma sin contar con información bancaria y certificación aprobadas.';
--     end if;
--   end if;
--   return NEW;
-- end;
-- $$;
--
-- -- 2. Revertir cambios en tabla public.datos_bancarios
-- alter table public.datos_bancarios drop constraint if exists uq_datos_bancarios_lavadero;
-- drop index if exists public.idx_datos_bancarios_lavadero_id;
-- delete from public.datos_bancarios where usuario_id is null;
-- alter table public.datos_bancarios alter column usuario_id set not null;
-- alter table public.datos_bancarios drop column if exists lavadero_id;
-- commit;
-- ============================================================
