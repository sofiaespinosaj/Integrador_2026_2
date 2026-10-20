# HU16 · Preflight Check y Protocolo de Reversión (Rollback)

Este documento es de ejecución obligatoria **antes de ejecutar** o migrar `20261019000000_hu16_evidencias_lavado_storage.sql` en cualquier entorno (pruebas, staging o producción).

## 1. Preflight Check (Captura de Estado Previo)

Antes de migrar, ejecute la siguiente consulta en PostgreSQL / Supabase SQL Editor y respalde los resultados exactos:

```sql
-- 1. Capturar políticas RLS actuales en public.evidencias_lavado
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'evidencias_lavado';

-- 2. Capturar políticas RLS en storage.objects para evidencias_lavado
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'storage' and tablename = 'objects' and qual like '%evidencias_lavado%';

-- 3. Capturar configuración actual del bucket
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'evidencias_lavado';

-- 4. Capturar índices actuales en public.evidencias_lavado
select indexname, indexdef
from pg_indexes
where schemaname = 'public' and tablename = 'evidencias_lavado';

-- 5. Chequeo de rutas repetidas (el índice único evidencias_lavado_archivo_url_uq falla si devuelve filas)
select archivo_url, count(*) as veces, array_agg(id order by created_at) as ids
from public.evidencias_lavado
group by archivo_url
having count(*) > 1;
-- Esperado: 0 filas.
```

**Si el chequeo 5 devuelve filas:** la migración se detiene sola (tiene una guarda al inicio) y no cambia nada. No se borra
nada automáticamente: revisen cada caso con el equipo (normalmente es el mismo archivo registrado dos veces), decidan cuál fila
se conserva y limpien a mano, con respaldo previo. Después vuelvan a correr el chequeo hasta que dé 0 filas.

## Aviso al grupo (obligatorio antes de ejecutar en la base compartida)

Nadie ejecuta esta migración en la base compartida sin avisar antes. Mensaje sugerido:

> Voy a aplicar la migración `20261019000000_hu16_evidencias_lavado_storage.sql` (HU16) en la base compartida.
> Hallazgo: en storage.objects existe la política `Permitir operaciones en evidencias_lavado` (rol public, ALL), que deja a
> cualquiera con la clave anon leer, subir, sobrescribir y borrar las evidencias. La migración la retira (solo afecta a ese bucket;
> no toca inspecciones-fotos de HU13/HU15 ni evidencias-verificaciones).
> Qué cambia: bucket `evidencias_lavado` privado (50 MB, JPEG/PNG/WEBP/MP4/MOV), se retira la política `conductor_gestiona_evidencias`
> (el conductor ya no puede borrar evidencias), se revoca UPDATE/DELETE a `authenticated` sobre `evidencias_lavado`, políticas nuevas de
> lectura/inserción y de subida a Storage, e índice único sobre `archivo_url`.
> Toca `storage.buckets` (global). No toca objetos de otras HU, salvo que alguien más use el bucket `evidencias_lavado`.
> Verificación y reversa: `docs/migraciones/HU16-preflight-y-reversa.md`. ¿Alguien tiene algo corriendo sobre `evidencias_lavado`
> o ese bucket? Si no hay objeciones, la aplico en la ventana acordada.

## 2. Procedimiento de Reversión (Rollback)

En caso de requerir revertir la migración (las definiciones de los pasos 4 y 5 son las capturadas en el preflight de la base
compartida; si el preflight de otro entorno difiere, usen el que respaldaron):

```sql
begin;

-- 1. Eliminar políticas nuevas creadas por la migración en storage y tablas
drop policy if exists "conductor_sube_evidencias_lavado" on storage.objects;
drop policy if exists "conductor_lee_evidencias_lavado" on storage.objects;
drop policy if exists "evidencias_lavado_insert_conductor" on public.evidencias_lavado;
drop policy if exists "evidencias_lavado_select_autorizados" on public.evidencias_lavado;

-- 2. Eliminar índice único creado por la migración
drop index if exists public.evidencias_lavado_archivo_url_uq;

-- 3. Restaurar permisos modificados (conceder update y delete revocados)
grant update, delete on table public.evidencias_lavado to authenticated;

-- 4. Recrear la política previa 'conductor_gestiona_evidencias' (definición real capturada en el preflight)
create policy "conductor_gestiona_evidencias"
  on public.evidencias_lavado
  for all
  to authenticated
  using (es_conductor_de(servicio_id))
  with check (es_conductor_de(servicio_id));

-- 5. Recrear la política abierta de Storage que retiró la migración (estado previo; REINTRODUCE el hueco de seguridad)
create policy "Permitir operaciones en evidencias_lavado"
  on storage.objects
  for all
  to public
  using (bucket_id = 'evidencias_lavado'::text)
  with check (bucket_id = 'evidencias_lavado'::text);

commit;
```

## 3. Script de Verificación Post-Migración

Ejecute estas consultas para verificar que la migración se aplicó correctamente y sin dejar huecos:

```sql
-- 1. Verificar configuración privada y límites del bucket
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'evidencias_lavado';
-- Esperado: public = false, file_size_limit = 52428800, mime_types con jpeg, png, webp, mp4, quicktime.

-- 2. Verificar inmutabilidad (UPDATE y DELETE revocados a authenticated)
select
  has_table_privilege('authenticated', 'public.evidencias_lavado', 'INSERT') as puede_insertar,
  has_table_privilege('authenticated', 'public.evidencias_lavado', 'SELECT') as puede_leer,
  has_table_privilege('authenticated', 'public.evidencias_lavado', 'UPDATE') as puede_actualizar,
  has_table_privilege('authenticated', 'public.evidencias_lavado', 'DELETE') as puede_eliminar;
-- Esperado: puede_insertar = true, puede_leer = true, puede_actualizar = false, puede_eliminar = false.

-- 3. Verificar políticas RLS activas en public.evidencias_lavado
select policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'evidencias_lavado';
-- Esperado: 'evidencias_lavado_select_autorizados' (cmd: SELECT) y 'evidencias_lavado_insert_conductor' (cmd: INSERT).
-- NO debe existir 'conductor_gestiona_evidencias' ni ninguna política con cmd UPDATE o DELETE.

-- 4. Verificar política RLS en storage.objects
select policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'storage' and tablename = 'objects' and policyname = 'conductor_sube_evidencias_lavado';
-- Esperado: 'conductor_sube_evidencias_lavado' (INSERT) y 'conductor_lee_evidencias_lavado' (SELECT), ambas con filtro de bucket_id 'evidencias_lavado'.

-- 6. Verificar que la política abierta ya no existe (debe devolver 0 filas)
select policyname, roles, cmd from pg_policies
where schemaname = 'storage' and tablename = 'objects' and policyname = 'Permitir operaciones en evidencias_lavado';
-- Esperado: 0 filas. Si aparece, el bucket sigue abierto a cualquiera con la clave anon.

-- 5. Verificar existencia del índice único sobre archivo_url
select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'evidencias_lavado'
  and indexname = 'evidencias_lavado_archivo_url_uq';
-- Esperado: 1 fila con CREATE UNIQUE INDEX ... ON public.evidencias_lavado USING btree (archivo_url).
```

