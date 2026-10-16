-- HU13 · D · REVERSA   (NO EJECUTADA — solo si hay que deshacer la migración D)
-- Borra el bucket SOLO si está vacío. Si tiene objetos, se detiene: las fotos son evidencia y su borrado es decisión de negocio
-- (retención), no de una reversa técnica. Para vaciarlo hay que hacerlo a propósito desde el backend o el panel de Storage.
begin;

do $$
begin
  if exists (select 1 from storage.objects o where o.bucket_id = 'inspecciones-fotos') then
    raise exception 'El bucket inspecciones-fotos tiene objetos: no se borra (son evidencia)';
  end if;
end $$;

delete from storage.buckets where id = 'inspecciones-fotos';

commit;
