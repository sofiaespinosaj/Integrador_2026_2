-- HU44 · B · REVERSA   (NO EJECUTADA — solo si hay que deshacer la migración B)
-- Borra el bucket SOLO si está vacío. Si tiene objetos, se detiene: Storage no permite borrar un bucket con objetos y las fotos de
-- perfil de personas no se borran por una reversa técnica. Para vaciarlo hay que hacerlo a propósito (backend o panel de Storage).
begin;

do $$
begin
  if exists (select 1 from storage.objects o where o.bucket_id = 'perfiles-fotos') then
    raise exception 'El bucket perfiles-fotos tiene objetos: no se borra';
  end if;
end $$;

delete from storage.buckets where id = 'perfiles-fotos';

commit;
