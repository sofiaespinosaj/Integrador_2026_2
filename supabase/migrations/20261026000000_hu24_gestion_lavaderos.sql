-- ============================================================
-- HU24 — Panel de gestión operativo para el encargado de lavadero
-- y control administrativo
--
-- 1. Actualización de políticas RLS en public.lavaderos:
--    - lavaderos_insert_propietario: Permitir inserción tanto para
--      el propietario autenticado (usuario_id = auth.uid()) como para
--      el Administrador General (public.es_admin()) registrando usuario_id NULL.
--    - lavaderos_update_propietario: Mantiene y asegura que solo el propietario
--      o el administrador general puedan actualizar el establecimiento.
--    - lavaderos_delete_propietario: Mantiene permisos para propietario y admin.
-- 2. Actualización de políticas RLS en public.tipos_lavado:
--    - tipos_lavado_insert_propietario: Permitir inserción al propietario del
--      lavadero vinculado O al administrador general (public.es_admin()).
-- 3. Storage: Ampliar permisos de inserción en bucket 'lavaderos-fotos' para
--    permitir subida por parte de administradores generales.
-- ============================================================

begin;

-- 1. Políticas RLS en public.lavaderos
drop policy if exists "lavaderos_insert_propietario" on public.lavaderos;

create policy "lavaderos_insert_propietario"
  on public.lavaderos
  for insert
  to authenticated
  with check (
    (usuario_id is not null and usuario_id = auth.uid())
    or (usuario_id is null and (select coalesce(public.es_admin(), false)))
  );

-- Asegurar que update_propietario soporte lavaderos creados por admin (usuario_id IS NULL)
drop policy if exists "lavaderos_update_propietario" on public.lavaderos;

create policy "lavaderos_update_propietario"
  on public.lavaderos
  for update
  to authenticated
  using (
    (usuario_id is not null and usuario_id = auth.uid())
    or (select coalesce(public.es_admin(), false))
  )
  with check (
    (usuario_id is not null and usuario_id = auth.uid())
    or (select coalesce(public.es_admin(), false))
  );

drop policy if exists "lavaderos_delete_propietario" on public.lavaderos;

create policy "lavaderos_delete_propietario"
  on public.lavaderos
  for delete
  to authenticated
  using (
    (usuario_id is not null and usuario_id = auth.uid())
    or (select coalesce(public.es_admin(), false))
  );

-- 2. Políticas RLS en public.tipos_lavado
drop policy if exists "tipos_lavado_insert_propietario" on public.tipos_lavado;

create policy "tipos_lavado_insert_propietario"
  on public.tipos_lavado
  for insert
  to authenticated
  with check (
    lavadero_id is not null
    and (
      exists (
        select 1 from public.lavaderos l
        where l.id = tipos_lavado.lavadero_id
          and l.usuario_id = auth.uid()
      )
      or (select coalesce(public.es_admin(), false))
    )
  );

drop policy if exists "tipos_lavado_update_propietario" on public.tipos_lavado;

create policy "tipos_lavado_update_propietario"
  on public.tipos_lavado
  for update
  to authenticated
  using (
    exists (
      select 1 from public.lavaderos l
      where l.id = tipos_lavado.lavadero_id
        and l.usuario_id = auth.uid()
    )
    or (select coalesce(public.es_admin(), false))
  )
  with check (
    exists (
      select 1 from public.lavaderos l
      where l.id = tipos_lavado.lavadero_id
        and l.usuario_id = auth.uid()
    )
    or (select coalesce(public.es_admin(), false))
  );

drop policy if exists "tipos_lavado_delete_propietario" on public.tipos_lavado;

create policy "tipos_lavado_delete_propietario"
  on public.tipos_lavado
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.lavaderos l
      where l.id = tipos_lavado.lavadero_id
        and l.usuario_id = auth.uid()
    )
    or (select coalesce(public.es_admin(), false))
  );

-- 3. Storage: Permitir subida y gestión de fotos para administradores
drop policy if exists "lavaderos_fotos_insert_autenticado" on storage.objects;
drop policy if exists "lavaderos_fotos_update_autenticado" on storage.objects;
drop policy if exists "lavaderos_fotos_delete_autenticado" on storage.objects;

create policy "lavaderos_fotos_insert_autenticado"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'lavaderos-fotos'
    and (
      ((storage.foldername(name))[1] = 'locales' and (storage.foldername(name))[2] = auth.uid()::text)
      or (select coalesce(public.es_admin(), false))
    )
  );

create policy "lavaderos_fotos_update_autenticado"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'lavaderos-fotos'
    and (
      ((storage.foldername(name))[1] = 'locales' and (storage.foldername(name))[2] = auth.uid()::text)
      or (select coalesce(public.es_admin(), false))
    )
  );

create policy "lavaderos_fotos_delete_autenticado"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'lavaderos-fotos'
    and (
      ((storage.foldername(name))[1] = 'locales' and (storage.foldername(name))[2] = auth.uid()::text)
      or (select coalesce(public.es_admin(), false))
    )
  );

commit;

-- ============================================================
-- SCRIPT DE REVERSIÓN (DOWN):
-- begin;
-- -- Restaurar políticas de HU20 para lavaderos (solo propietario)
-- drop policy if exists "lavaderos_insert_propietario" on public.lavaderos;
-- create policy "lavaderos_insert_propietario" on public.lavaderos for insert to authenticated with check (usuario_id = auth.uid());
-- drop policy if exists "lavaderos_update_propietario" on public.lavaderos;
-- create policy "lavaderos_update_propietario" on public.lavaderos for update to authenticated using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
-- drop policy if exists "lavaderos_delete_propietario" on public.lavaderos;
-- create policy "lavaderos_delete_propietario" on public.lavaderos for delete to authenticated using (usuario_id = auth.uid());
-- -- Restaurar políticas de HU20 para tipos_lavado
-- drop policy if exists "tipos_lavado_insert_propietario" on public.tipos_lavado;
-- create policy "tipos_lavado_insert_propietario" on public.tipos_lavado for insert to authenticated with check (lavadero_id is not null and exists (select 1 from public.lavaderos l where l.id = tipos_lavado.lavadero_id and l.usuario_id = auth.uid()));
-- drop policy if exists "tipos_lavado_update_propietario" on public.tipos_lavado;
-- create policy "tipos_lavado_update_propietario" on public.tipos_lavado for update to authenticated using (exists (select 1 from public.lavaderos l where l.id = tipos_lavado.lavadero_id and l.usuario_id = auth.uid()));
-- drop policy if exists "tipos_lavado_delete_propietario" on public.tipos_lavado;
-- create policy "tipos_lavado_delete_propietario" on public.tipos_lavado for delete to authenticated using (exists (select 1 from public.lavaderos l where l.id = tipos_lavado.lavadero_id and l.usuario_id = auth.uid()));
-- commit;
-- ============================================================
