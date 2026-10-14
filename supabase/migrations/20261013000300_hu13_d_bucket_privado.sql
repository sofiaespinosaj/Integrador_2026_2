-- ============================================================
-- HU13 · MIGRACIÓN D de 4 · bucket privado de fotos de inspección   (NO EJECUTADA — la ejecuta Sofía)
-- Independiente de A, B y C, pero el backend la necesita antes de aceptar la primera foto.
--
-- Qué hace: crea el bucket PRIVADO inspecciones-fotos (límite 5 MB, solo image/jpeg). NO crea ninguna política sobre
-- storage.objects: ningún usuario de la app puede subir, listar ni leer ahí. El backend sube con la llave de servicio y entrega
-- lecturas por URL firmada de vida corta (180 s).
-- Guardia: se detiene si ya existe una política de storage.objects para anon/authenticated/public que NO se limite a un bucket
-- (bucket_id): una política así abriría también el bucket nuevo. Los nombres de política no son datos personales.
-- Reversa: D-reversa.sql (borra el bucket SOLO si está vacío; Storage no permite borrar un bucket con objetos).
-- ============================================================
begin;

do $$
declare
  v_abiertas text;
begin
  select string_agg(p.policyname, ', ' order by p.policyname) into v_abiertas
    from pg_policies p
   where p.schemaname = 'storage' and p.tablename = 'objects'
     and p.roles && array['anon', 'authenticated', 'public']::name[]
     and coalesce(p.qual, '') || coalesce(p.with_check, '') not like '%bucket_id%';
  if v_abiertas is not null then
    raise exception 'Hay políticas de storage.objects que no se limitan a un bucket (%): abrirían el bucket nuevo; no se continúa', v_abiertas;
  end if;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('inspecciones-fotos', 'inspecciones-fotos', false, 5242880, array['image/jpeg'])
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg'];

commit;
