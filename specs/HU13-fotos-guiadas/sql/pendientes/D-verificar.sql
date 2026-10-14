-- HU13 · D · VERIFICACIÓN (solo lectura, un JSON). Esperado: "todo_ok": true
select jsonb_build_object(
  'bucket', (
    select jsonb_build_object('public', b.public, 'file_size_limit', b.file_size_limit, 'allowed_mime_types', b.allowed_mime_types)
    from storage.buckets b where b.id = 'inspecciones-fotos'),
  'politicas_que_alcanzan_el_bucket', (
    select coalesce(jsonb_agg(p.policyname order by p.policyname), '[]'::jsonb)
    from pg_policies p
    where p.schemaname = 'storage' and p.tablename = 'objects'
      and p.roles && array['anon', 'authenticated', 'public']::name[]
      and (coalesce(p.qual, '') || coalesce(p.with_check, '') not like '%bucket_id%'
           or coalesce(p.qual, '') || coalesce(p.with_check, '') like '%inspecciones-fotos%')),
  'todo_ok',
      exists (select 1 from storage.buckets b where b.id = 'inspecciones-fotos' and b.public = false
                and b.file_size_limit = 5242880 and b.allowed_mime_types = array['image/jpeg'])
  and not exists (select 1 from pg_policies p
                   where p.schemaname = 'storage' and p.tablename = 'objects'
                     and p.roles && array['anon', 'authenticated', 'public']::name[]
                     and (coalesce(p.qual, '') || coalesce(p.with_check, '') not like '%bucket_id%'
                          or coalesce(p.qual, '') || coalesce(p.with_check, '') like '%inspecciones-fotos%'))
) as verificacion_d;
