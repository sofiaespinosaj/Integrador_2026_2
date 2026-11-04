-- ============================================================
-- HUM4 — Notas o recomendaciones especiales del cliente al solicitar un servicio
--
-- Agrega la columna `notas` de tipo TEXT en `public.servicios`
-- permitiendo valores nulos o vacíos, con límite de hasta 300 caracteres.
--
-- REVERSIÓN (DOWN):
-- begin;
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

comment on column public.servicios.notas is 'Notas, recomendaciones o instrucciones especiales ingresadas por el cliente al solicitar el servicio (HUM4). Opcional, máximo 300 caracteres.';

commit;

