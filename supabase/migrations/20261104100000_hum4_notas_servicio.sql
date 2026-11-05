-- ============================================================
-- HUM4 — Notas o recomendaciones especiales del cliente al solicitar un servicio
--
-- Agrega la columna `notas` de tipo TEXT en `public.servicios`
-- permitiendo valores nulos o vacíos, con límite de hasta 300 caracteres.
--
-- · anonimizar_cuenta (HU33 - Derecho al olvido) NO se redefine directamente para
--   no romper las guardias por md5 de HU15 y HU19: un trigger BEFORE UPDATE deja
--   `notas` en NULL cuando el servicio es anonimizado (direccion_recogida = 'Dirección eliminada').
--
-- REVERSIÓN (DOWN):
-- begin;
-- drop trigger if exists trg_servicios_notas_anonimo on public.servicios;
-- drop function if exists public.servicios_notas_anonimo();
-- alter table public.servicios drop constraint if exists servicios_notas_length_check;
-- alter table public.servicios drop column if exists notas;
-- commit;
-- ============================================================

begin;

alter table public.servicios
  add column if not exists notas text null;

-- Validación de longitud máxima (hasta 300 caracteres)
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'servicios_notas_length_check'
  ) then
    alter table public.servicios
      add constraint servicios_notas_length_check
      check (notas is null or length(notas) <= 300);
  end if;
end $$;

-- Derecho al olvido / Habeas Data (HU33):
-- Limpia las notas especiales cuando el servicio es anonimizado.
create or replace function public.servicios_notas_anonimo()
returns trigger language plpgsql as $$
begin
  if new.direccion_recogida = 'Dirección eliminada' then
    new.notas := null;
  end if;
  return new;
end $$;

drop trigger if exists trg_servicios_notas_anonimo on public.servicios;
create trigger trg_servicios_notas_anonimo
  before insert or update on public.servicios
  for each row execute function public.servicios_notas_anonimo();

comment on column public.servicios.notas is 'Notas, recomendaciones o instrucciones especiales ingresadas por el cliente al solicitar el servicio (HUM4). Opcional, máximo 300 caracteres.';

commit;

