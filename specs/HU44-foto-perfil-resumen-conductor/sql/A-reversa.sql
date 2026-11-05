-- HU44 · A · REVERSA   (NO EJECUTADA — solo si hay que deshacer la migración A)
-- Borra public.fotos_perfil. Se detiene si el bucket perfiles-fotos tiene objetos: sin la tabla, esos archivos quedarían huérfanos.
-- Primero hay que vaciarlo a propósito (desde el backend con «Quitar foto» o desde el panel de Storage) y luego repetir esta reversa.
begin;

do $$
begin
  if exists (select 1 from storage.buckets b where b.id = 'perfiles-fotos')
     and exists (select 1 from storage.objects o where o.bucket_id = 'perfiles-fotos') then
    raise exception 'El bucket perfiles-fotos tiene objetos: vacíalo antes de borrar fotos_perfil (quedarían archivos huérfanos)';
  end if;
end $$;

drop table if exists public.fotos_perfil;

commit;
