-- ============================================================================
-- HU16 · MIGRACIÓN: Bucket privado y políticas RLS para evidencias de lavado
-- Archivo: supabase/migrations/20261019000000_hu16_evidencias_lavado_storage.sql
--
-- 1. QUÉ CAMBIA:
--    - Configura el bucket 'evidencias_lavado' en storage.buckets como PRIVADO (public = false),
--      con límite de 52,428,800 bytes (50 MB) y tipos MIME restringidos (JPEG, PNG, WEBP, MP4, MOV).
--    - Revoca la política previa 'conductor_gestiona_evidencias'.
--    - Establece inmutabilidad pericial en public.evidencias_lavado con REVOKE explícito de UPDATE y DELETE.
--    - Crea índice único en public.evidencias_lavado (archivo_url) para prevenir carreras de inserción y proteger Storage.
--    - Corrige la política de SELECT usando (select public.es_admin()) para administradores y
--      s.cliente_id = (select public.mi_cliente_id()) para clientes dueños de servicios.
--    - ELIMINA la política abierta 'Permitir operaciones en evidencias_lavado' de storage.objects (rol public, ALL,
--      solo por bucket_id): con ella cualquiera con la clave anon podía listar, leer, subir, sobrescribir y borrar las
--      evidencias, y anulaba las políticas nuevas (las permisivas se suman con OR). Solo afecta al bucket evidencias_lavado.
--    - Añade política RLS en storage.objects para que solo el conductor asignado pueda subir archivos
--      a su respectiva carpeta servicios/{servicio_id}/* cuando el servicio esté en fase de lavado, y otra para que
--      solo ese conductor las lea desde la app (el backend entrega URLs firmadas con la llave de servicio).
--    - NOTA: el REVOKE de UPDATE/DELETE afecta a todo el rol authenticated (incluido admin_todo). El backend usa la llave de
--      servicio y anonimizar_cuenta es SECURITY DEFINER, así que no se ven afectados.
--
-- 2. OBJETOS DE OTRA HU Y ADVERTENCIA DE IMPACTO COMPARTIDO:
--    - ADVERTENCIA: storage.buckets es una tabla global de Supabase. El 'on conflict (id) do update'
--      modifica la configuración del bucket 'evidencias_lavado'. Si este bucket ya existía o era
--      compartido con otros flujos, se ajusta a PRIVADO y se actualizan límites y extensiones.
--    - REGLA DE EQUIPO: ¡AVISAR AL GRUPO ANTES DE EJECUTAR EN LA BASE DE DATOS COMPARTIDA!
--      Nadie debe aplicar esta migración en staging/producción sin previa coordinación.
--
-- 3. PROTOCOLO DE PREFLIGHT Y ROLLBACK (incluye el chequeo de rutas repetidas, que esta migración también verifica):
--    - Ver detalle obligatorio en: docs/migraciones/HU16-preflight-y-reversa.md
--    - Reversión básica:
--      drop policy if exists conductor_sube_evidencias_lavado on storage.objects;
--      drop policy if exists evidencias_lavado_insert_conductor on public.evidencias_lavado;
--      drop policy if exists evidencias_lavado_select_autorizados on public.evidencias_lavado;
--      drop policy if exists conductor_lee_evidencias_lavado on storage.objects;
--      drop index if exists public.evidencias_lavado_archivo_url_uq;
--      (y recrear las dos políticas retiradas: conductor_gestiona_evidencias y la de Storage abierta; ver el documento).
-- ============================================================================

begin;

-- 0. Guarda previa: el índice único de más abajo no puede crearse si ya hay rutas repetidas.
--    No borra ni modifica nada: si hay duplicados, se detiene y no se aplica ningún cambio.
do $$
declare
  v_repetidas integer;
begin
  select count(*) into v_repetidas
  from (
    select archivo_url
    from public.evidencias_lavado
    group by archivo_url
    having count(*) > 1
  ) d;

  if v_repetidas > 0 then
    raise exception 'HU16: hay % archivo_url repetidas en evidencias_lavado; resuélvalas antes de migrar (ver docs/migraciones/HU16-preflight-y-reversa.md, preflight 5). No se aplicó nada.', v_repetidas;
  end if;
end $$;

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

-- 2. Revocación de políticas obsoletas o permisivas en evidencias_lavado
drop policy if exists "conductor_gestiona_evidencias" on public.evidencias_lavado;
drop policy if exists "evidencias_lavado_select_asignados" on public.evidencias_lavado;
drop policy if exists "evidencias_lavado_select_autorizados" on public.evidencias_lavado;
drop policy if exists "evidencias_lavado_insert_conductor" on public.evidencias_lavado;

-- 3. Habilitación de RLS e inmutabilidad absoluta en evidencias_lavado
alter table public.evidencias_lavado enable row level security;
revoke update, delete on table public.evidencias_lavado from authenticated;

-- Índice único sobre archivo_url para evitar duplicados concurrentes y salvaguardar Storage
create unique index if not exists evidencias_lavado_archivo_url_uq
  on public.evidencias_lavado (archivo_url);

-- Política de lectura: Conductor asignado, cliente del servicio o administradores
create policy "evidencias_lavado_select_autorizados"
  on public.evidencias_lavado
  for select
  to authenticated
  using (
    (select public.es_admin())
    -- Conductor asignado al servicio
    or exists (
      select 1 from public.servicios s
      join public.conductores c on c.id = s.conductor_id
      where s.id = evidencias_lavado.servicio_id
        and c.user_id = auth.uid()
    )
    -- Cliente dueño del servicio (evaluado contra mi_cliente_id(), solo evidencias publicadas)
    or exists (
      select 1 from public.servicios s
      where s.id = evidencias_lavado.servicio_id
        and s.cliente_id = (select public.mi_cliente_id())
        and evidencias_lavado.publicado = true
    )
  );

-- Política de inserción blindada: Conductor asignado y validación de prefijo contra servicio_id
create policy "evidencias_lavado_insert_conductor"
  on public.evidencias_lavado
  for insert
  to authenticated
  with check (
    starts_with(archivo_url, 'servicios/' || servicio_id::text || '/')
    and archivo_url !~ '(\.\.|//|^https?:)'
    and exists (
      select 1 from public.servicios s
      join public.conductores c on c.id = s.conductor_id
      where s.id = evidencias_lavado.servicio_id
        and c.user_id = auth.uid()
        and s.estado in ('en_lavadero', 'lavado_en_proceso')
    )
  );

-- 4. Políticas de Storage para el bucket evidencias_lavado
-- Política abierta preexistente (rol public, ALL, solo por bucket_id): se retira. Su condición se limita a este bucket,
-- así que no afecta a inspecciones-fotos (HU13/HU15) ni a evidencias-verificaciones.
drop policy if exists "Permitir operaciones en evidencias_lavado" on storage.objects;
drop policy if exists "conductor_sube_evidencias_lavado" on storage.objects;
drop policy if exists "conductor_lee_evidencias_lavado" on storage.objects;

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

-- Lectura desde la app: solo el conductor asignado y solo de la carpeta de su servicio (respaldo del visor del frontend).
create policy "conductor_lee_evidencias_lavado"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'evidencias_lavado'
    and (storage.foldername(name))[1] = 'servicios'
    and exists (
      select 1 from public.servicios s
      join public.conductores c on c.id = s.conductor_id
      where s.id::text = (storage.foldername(name))[2]
        and c.user_id = auth.uid()
    )
  );

commit;
