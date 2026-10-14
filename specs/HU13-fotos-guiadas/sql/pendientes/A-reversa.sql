-- HU13 · A · REVERSA   (NO EJECUTADA — solo si hay que deshacer la migración A)
-- Se detiene si las tablas ya tienen filas: quitar columnas perdería evidencia. Ejecutar ANTES las reversas de C y B.
-- Sobre inspeccion_fotos.id: la migración A lo agregó solo si NO existía (consulta 02: inspeccion_fotos_pk.tiene_columna_id).
-- Si la consulta 02 dijo tiene_columna_id = true, deja comentadas las dos líneas de id y de la llave primaria.
begin;

do $$
begin
  if exists (select 1 from public.inspecciones) or exists (select 1 from public.inspeccion_fotos) then
    raise exception 'Las tablas tienen filas: la reversa borraría evidencia; no se continúa';
  end if;
  if exists (select 1 from pg_trigger where tgrelid in ('public.inspecciones'::regclass, 'public.inspeccion_fotos'::regclass)
                and tgname like 'hu13\_%') then
    raise exception 'Todavía están los triggers de la migración B: ejecuta antes B-reversa.sql';
  end if;
end $$;

drop index if exists public.inspeccion_fotos_clave_toma_uq;
drop index if exists public.inspeccion_fotos_intento_uq;
drop index if exists public.inspeccion_fotos_vigente_uq;

alter table public.inspeccion_fotos
  drop constraint if exists inspeccion_fotos_metricas_check,
  drop constraint if exists inspeccion_fotos_problemas_check,
  drop constraint if exists inspeccion_fotos_confirmada_check,
  drop constraint if exists inspeccion_fotos_estado_check,
  drop constraint if exists inspeccion_fotos_intento_check;

alter table public.inspecciones
  drop constraint if exists inspecciones_version_plantilla_check,
  drop constraint if exists inspecciones_cierre_check,
  drop constraint if exists inspecciones_estado_check;

alter table public.inspeccion_fotos
  drop column if exists confirmada_at,
  drop column if exists confirmada_por,
  drop column if exists con_advertencias,
  drop column if exists problemas,
  drop column if exists aceptable,
  drop column if exists metricas,
  drop column if exists clave_toma,
  drop column if exists estado,
  drop column if exists intento;

-- Solo si la consulta 02 dijo tiene_columna_id = false (la migración A creó la columna y la llave primaria):
-- alter table public.inspeccion_fotos drop constraint if exists inspeccion_fotos_pkey;
-- alter table public.inspeccion_fotos drop column if exists id;

alter table public.inspecciones
  drop column if exists version_plantilla,
  drop column if exists cerrada_at,
  drop column if exists cerrada_por,
  drop column if exists estado;

comment on column public.inspeccion_fotos.foto_url is null;
comment on column public.inspeccion_fotos.angulo is null;

commit;
