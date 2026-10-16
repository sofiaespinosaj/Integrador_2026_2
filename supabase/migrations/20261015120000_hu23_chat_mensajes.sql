-- ============================================================
-- HU23 — Chat en Tiempo Real entre Cliente y Conductor
--
-- 1. Asegura estructura, índices y restricciones en la tabla mensajes.
-- 2. Asegura que mensajes esté en supabase_realtime para WebSockets.
-- 3. Habilita RLS con políticas para participantes y administrador.
-- 4. Valida que el servicio esté en estado operativo para permitir envíos.
-- ============================================================

begin;

-- 1. Tabla mensajes
create table if not exists public.mensajes (
  id uuid primary key default gen_random_uuid(),
  servicio_id uuid not null references public.servicios(id) on delete cascade,
  remitente_id uuid not null,
  contenido text not null,
  leido_at timestamptz,
  created_at timestamptz not null default now()
);

-- Restricción de longitud de contenido
do $$
begin
  if not exists (
    select 1 from pg_constraint 
    where conname = 'mensajes_contenido_valido' and conrelid = 'public.mensajes'::regclass
  ) then
    alter table public.mensajes
      add constraint mensajes_contenido_valido
      check (length(trim(contenido)) > 0 and length(contenido) <= 1000);
  end if;
end $$;

-- Índices de consulta rápida
create index if not exists idx_mensajes_servicio_created 
  on public.mensajes(servicio_id, created_at asc);

create index if not exists idx_mensajes_servicio_remitente_leido 
  on public.mensajes(servicio_id, remitente_id, leido_at);

-- 2. Publicación en Realtime para WebSockets
do $$
begin
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'mensajes'
  ) then
    alter publication supabase_realtime add table public.mensajes;
  end if;
end $$;

-- 3. Habilitar RLS
alter table public.mensajes enable row level security;

-- Limpiar políticas anteriores si existiesen
drop policy if exists "participantes_y_admin_leen_mensajes" on public.mensajes;
drop policy if exists "participantes_envian_mensajes_activos" on public.mensajes;
drop policy if exists "receptor_marca_leido_mensajes" on public.mensajes;
drop policy if exists "admin_gestion_mensajes" on public.mensajes;

-- Política de lectura: clientes y conductores del servicio, o administrador
create policy "participantes_y_admin_leen_mensajes"
  on public.mensajes
  for select
  to authenticated
  using (
    public.es_participante(servicio_id) 
    or public.es_admin()
  );

-- Política de inserción:
--  - Remitente debe ser el usuario autenticado
--  - Debe ser participante del servicio
--  - El servicio debe estar en estado operativo (entre conductor_asignado y vehiculo_entregado)
create policy "participantes_envian_mensajes_activos"
  on public.mensajes
  for insert
  to authenticated
  with check (
    remitente_id = auth.uid()
    and public.es_participante(servicio_id)
    and exists (
      select 1 from public.servicios s
      where s.id = servicio_id
        and s.estado in (
          'conductor_asignado',
          'en_camino_recogida',
          'inspeccion_inicial',
          'en_camino_lavadero',
          'en_lavadero',
          'lavado_en_proceso',
          'lavado_terminado',
          'en_camino_regreso',
          'vehiculo_entregado'
        )
    )
  );

-- Política de actualización: el receptor puede marcar como leído
create policy "receptor_marca_leido_mensajes"
  on public.mensajes
  for update
  to authenticated
  using (
    public.es_participante(servicio_id)
    and remitente_id <> auth.uid()
  )
  with check (
    public.es_participante(servicio_id)
    and remitente_id <> auth.uid()
  );

-- 5. Trigger de seguridad en BD para privacidad (garantiza que inserciones directas a Supabase
--    también enmascaren números de teléfono personales).
create or replace function public.sanitizar_mensaje_telefono()
returns trigger as $$
begin
  NEW.contenido := regexp_replace(
    NEW.contenido,
    '(?:\+?57[\s._\-\/\(\)]*)?3(?:[\s._\-\/\(\)]*[0-9]){9}|\y[0-9](?:[\s._\-\/\(\)]*[0-9]){6,9}\y',
    '[teléfono oculto por seguridad]',
    'gi'
  );
  return NEW;
end;
$$ language plpgsql security definer;

drop trigger if exists trg_sanitizar_mensaje_telefono on public.mensajes;
create trigger trg_sanitizar_mensaje_telefono
  before insert or update on public.mensajes
  for each row
  execute function public.sanitizar_mensaje_telefono();

commit;

