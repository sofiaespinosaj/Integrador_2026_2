-- ============================================================
-- Teléfono de contacto del conductor (datos personales) · se ejecuta A MANO en el SQL Editor, antes de desplegar el backend.
--
-- · clientes.telefono ya existe (varchar(30), opcional). Aquí se crea la misma columna en conductores.
-- · Formato: 7 a 15 dígitos con «+» opcional (lo normaliza el backend antes de guardar). Solo la columna nueva lleva el CHECK: en clientes
--   no se agrega para no chocar con valores anteriores.
-- · anonimizar_cuenta (HU33) NO se redefine: un trigger deja el teléfono en NULL cuando la fila queda anonimizada (cédula «E-…»), así el
--   cuerpo vigente de la función (con su guardia por md5) queda intacto.
-- Reversa: comentada al final de este archivo.
-- ============================================================
begin;

alter table public.conductores add column if not exists telefono varchar(30);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'conductores_telefono_formato_ck') then
    alter table public.conductores
      add constraint conductores_telefono_formato_ck check (telefono is null or telefono ~ '^\+?[0-9]{7,15}$');
  end if;
end $$;

create or replace function public.conductores_telefono_anonimo()
returns trigger language plpgsql as $$
begin
  if new.cedula like 'E-%' then new.telefono := null; end if;
  return new;
end $$;

drop trigger if exists trg_conductores_telefono_anonimo on public.conductores;
create trigger trg_conductores_telefono_anonimo
  before insert or update on public.conductores
  for each row execute function public.conductores_telefono_anonimo();

commit;

-- Reversa:
-- begin;
-- drop trigger if exists trg_conductores_telefono_anonimo on public.conductores;
-- drop function if exists public.conductores_telefono_anonimo();
-- alter table public.conductores drop constraint if exists conductores_telefono_formato_ck;
-- alter table public.conductores drop column if exists telefono;
-- commit;
