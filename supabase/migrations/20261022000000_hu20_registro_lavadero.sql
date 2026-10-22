-- ============================================================
-- HU20 — Registro de Lavadero Aliado y Catálogo de Servicios
--
-- 1. Ampliación de tabla public.lavaderos:
--    - usuario_id: FK hacia auth.users(id) para asociar el lavadero al propietario autenticado.
--    - nit: número de identificación tributaria del establecimiento.
-- 2. Habilitación de RLS en public.lavaderos con políticas para propietario y catálogo público.
-- 3. Habilitación de RLS en public.tipos_lavado con políticas de inserción y modificación para el propietario del lavadero.
-- 4. Creación y configuración del bucket público 'lavaderos-fotos' en Supabase Storage con políticas RLS.
-- ============================================================

begin;

-- 1. Columnas usuario_id y nit en lavaderos
-- NOTA HU33: Si se añade la FK, debe ser estrictamente ON DELETE SET NULL para no bloquear la eliminación de cuentas (iniciar_eliminacion).
alter table public.lavaderos
  add column if not exists usuario_id uuid references auth.users(id) on delete set null,
  add column if not exists nit text;

create unique index if not exists lavaderos_usuario_id_unique_idx on public.lavaderos (usuario_id) where usuario_id is not null;
create unique index if not exists lavaderos_nit_unique_idx on public.lavaderos (nit) where nit is not null;

-- 2. Habilitación y políticas RLS en public.lavaderos
alter table public.lavaderos enable row level security;

drop policy if exists "lavaderos_select_publico" on public.lavaderos;
drop policy if exists "lavaderos_insert_propietario" on public.lavaderos;
drop policy if exists "lavaderos_update_propietario" on public.lavaderos;
drop policy if exists "lavaderos_delete_propietario" on public.lavaderos;

-- Lectura:
-- - Lavaderos activos para cualquier usuario (permite catálogo público y tracking de servicios express/aliados)
-- - Propietario puede ver su propio lavadero en cualquier estado
-- - Administradores pueden ver todos los lavaderos
create policy "lavaderos_select_publico"
  on public.lavaderos
  for select
  using (
    estado = 'activo'
    or (auth.uid() is not null and usuario_id = auth.uid())
    or (select coalesce(public.es_admin(), false))
  );

-- Inserción:
-- El usuario autenticado solo puede registrar un lavadero asignando su propio usuario_id (auth.uid())
create policy "lavaderos_insert_propietario"
  on public.lavaderos
  for insert
  to authenticated
  with check (
    usuario_id = auth.uid()
  );

-- Actualización:
-- Solo el propietario (o un admin) puede actualizar la información de su establecimiento
create policy "lavaderos_update_propietario"
  on public.lavaderos
  for update
  to authenticated
  using (
    usuario_id = auth.uid()
    or (select coalesce(public.es_admin(), false))
  )
  with check (
    usuario_id = auth.uid()
    or (select coalesce(public.es_admin(), false))
  );

-- Eliminación:
create policy "lavaderos_delete_propietario"
  on public.lavaderos
  for delete
  to authenticated
  using (
    usuario_id = auth.uid()
    or (select coalesce(public.es_admin(), false))
  );

-- 3. Habilitación y políticas RLS en public.tipos_lavado
alter table public.tipos_lavado enable row level security;

drop policy if exists "tipos_lavado_select" on public.tipos_lavado;
drop policy if exists "tipos_lavado_insert_propietario" on public.tipos_lavado;
drop policy if exists "tipos_lavado_update_propietario" on public.tipos_lavado;
drop policy if exists "tipos_lavado_delete_propietario" on public.tipos_lavado;

-- Lectura de paquetes de lavado:
-- - Paquetes activos (o servicios globales con lavadero_id nulo) son visibles para clientes
-- - El dueño del lavadero puede consultar todos los paquetes (activos e inactivos) de su establecimiento
-- - Administradores pueden ver todos
create policy "tipos_lavado_select"
  on public.tipos_lavado
  for select
  using (
    activo = true
    or (
      auth.uid() is not null
      and exists (
        select 1 from public.lavaderos l
        where l.id = tipos_lavado.lavadero_id
          and l.usuario_id = auth.uid()
      )
    )
    or (select coalesce(public.es_admin(), false))
  );

-- Inserción de paquetes:
-- El usuario autenticado solo puede insertar paquetes vinculados a un lavadero que le pertenezca
create policy "tipos_lavado_insert_propietario"
  on public.tipos_lavado
  for insert
  to authenticated
  with check (
    lavadero_id is not null
    and exists (
      select 1 from public.lavaderos l
      where l.id = tipos_lavado.lavadero_id
        and l.usuario_id = auth.uid()
    )
  );

-- Actualización de paquetes:
-- Solo el dueño del lavadero vinculado puede actualizar sus propios servicios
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

-- Eliminación de paquetes:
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

-- 4. Bucket de almacenamiento en Supabase Storage para fotos de establecimientos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'lavaderos-fotos',
  'lavaderos-fotos',
  true,
  10485760, -- 10 MB límite por foto
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = true,
      file_size_limit = 10485760,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Políticas de Storage para el bucket lavaderos-fotos
drop policy if exists "lavaderos_fotos_select_publica" on storage.objects;
drop policy if exists "lavaderos_fotos_insert_autenticado" on storage.objects;
drop policy if exists "lavaderos_fotos_update_autenticado" on storage.objects;
drop policy if exists "lavaderos_fotos_delete_autenticado" on storage.objects;

create policy "lavaderos_fotos_select_publica"
  on storage.objects
  for select
  using (bucket_id = 'lavaderos-fotos');

create policy "lavaderos_fotos_insert_autenticado"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'lavaderos-fotos'
    and (storage.foldername(name))[1] = 'locales'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

create policy "lavaderos_fotos_update_autenticado"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'lavaderos-fotos'
    and (storage.foldername(name))[1] = 'locales'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

create policy "lavaderos_fotos_delete_autenticado"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'lavaderos-fotos'
    and (storage.foldername(name))[1] = 'locales'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

commit;

-- ============================================================
-- SCRIPT DE REVERSIÓN (DOWN):
-- En caso de requerir rollback manual en ambiente compartido:
--
-- begin;
-- drop policy if exists "lavaderos_fotos_delete_autenticado" on storage.objects;
-- drop policy if exists "lavaderos_fotos_update_autenticado" on storage.objects;
-- drop policy if exists "lavaderos_fotos_insert_autenticado" on storage.objects;
-- drop policy if exists "lavaderos_fotos_select_publica" on storage.objects;
-- delete from storage.buckets where id = 'lavaderos-fotos';
-- drop policy if exists "tipos_lavado_delete_propietario" on public.tipos_lavado;
-- drop policy if exists "tipos_lavado_update_propietario" on public.tipos_lavado;
-- drop policy if exists "tipos_lavado_insert_propietario" on public.tipos_lavado;
-- drop policy if exists "tipos_lavado_select" on public.tipos_lavado;
-- alter table public.tipos_lavado disable row level security;
-- drop policy if exists "lavaderos_delete_propietario" on public.lavaderos;
-- drop policy if exists "lavaderos_update_propietario" on public.lavaderos;
-- drop policy if exists "lavaderos_insert_propietario" on public.lavaderos;
-- drop policy if exists "lavaderos_select_publico" on public.lavaderos;
-- alter table public.lavaderos disable row level security;
-- drop index if exists public.lavaderos_nit_unique_idx;
-- drop index if exists public.lavaderos_usuario_id_unique_idx;
-- alter table public.lavaderos drop column if exists nit;
-- alter table public.lavaderos drop column if exists usuario_id;
-- commit;
-- ============================================================
