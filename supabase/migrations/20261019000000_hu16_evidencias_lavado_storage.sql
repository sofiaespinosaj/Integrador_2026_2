-- ============================================================
-- HU16 · MIGRACIÓN: Bucket privado y políticas RLS para evidencias de lavado
-- 
-- 1. Crea o actualiza el bucket estrictamente PRIVADO 'evidencias_lavado'
--    con límite de 50 MB (para clips de video de hasta 30s) y tipos MIME autorizados.
-- 2. Revoca la política 'conductor_gestiona_evidencias' con permiso ALL sobre evidencias_lavado.
-- 3. Implementa inmutabilidad pericial (solo INSERT y SELECT, denegando UPDATE y DELETE).
-- 4. Restringe subidas de Storage exclusivamente al conductor asignado al servicio bajo la ruta servicios/{servicio_id}/*.
-- ============================================================

begin;

-- 1. Configuración de Bucket Privado en Supabase Storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'evidencias_lavado',
  'evidencias_lavado',
  false,
  52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 52428800,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime'];

-- 2. Revocación de política ALL en evidencias_lavado
drop policy if exists "conductor_gestiona_evidencias" on public.evidencias_lavado;
drop policy if exists "evidencias_lavado_select_asignados" on public.evidencias_lavado;
drop policy if exists "evidencias_lavado_insert_conductor" on public.evidencias_lavado;

-- 3. Habilitación de RLS e inmutabilidad en evidencias_lavado
alter table public.evidencias_lavado enable row level security;

-- Política de lectura: Conductor asignado, cliente del servicio o administradores
create policy "evidencias_lavado_select_autorizados"
  on public.evidencias_lavado
  for select
  to authenticated
  using (
    -- Service role o admin
    auth.jwt() ->> 'role' = 'service_role'
    or exists (
      select 1 from public.usuarios u
      where u.id = auth.uid() and u.rol = 'admin'
    )
    -- Conductor asignado al servicio
    or exists (
      select 1 from public.servicios s
      join public.conductores c on c.id = s.conductor_id
      where s.id = evidencias_lavado.servicio_id
        and c.user_id = auth.uid()
    )
    -- Cliente dueño del servicio (solo evidencias publicadas)
    or exists (
      select 1 from public.servicios s
      where s.id = evidencias_lavado.servicio_id
        and s.cliente_id = auth.uid()
        and evidencias_lavado.publicado = true
    )
  );

-- Política de inserción: Solo conductor asignado cuando el servicio está en fase de lavado
create policy "evidencias_lavado_insert_conductor"
  on public.evidencias_lavado
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.servicios s
      join public.conductores c on c.id = s.conductor_id
      where s.id = evidencias_lavado.servicio_id
        and c.user_id = auth.uid()
        and s.estado in ('en_lavadero', 'lavado_en_proceso')
    )
  );

-- Nota de seguridad: NO se definen políticas para UPDATE ni DELETE para authenticated.
-- Esto asegura la inmutabilidad de la cadena de custodia pericial de las fotos de lavado.

-- 4. Políticas de Storage para subida de objetos en evidencias_lavado
drop policy if exists "conductor_sube_evidencias_lavado" on storage.objects;

create policy "conductor_sube_evidencias_lavado"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'evidencias_lavado'
    -- La ruta debe iniciar por 'servicios/'
    and (storage.foldername(name))[1] = 'servicios'
    -- El conductor debe ser el asignado al servicio en la carpeta
    and exists (
      select 1 from public.servicios s
      join public.conductores c on c.id = s.conductor_id
      where s.id::text = (storage.foldername(name))[2]
        and c.user_id = auth.uid()
        and s.estado in ('en_lavadero', 'lavado_en_proceso')
    )
  );

commit;
