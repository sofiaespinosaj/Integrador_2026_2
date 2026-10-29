-- ============================================================
-- HU39 · Recordatorios predictivos de lavado según historial de uso y clima local
--
-- Criterios cubiertos:
--   1. Agrega la columna `recibir_recordatorios_lavado BOOLEAN NOT NULL DEFAULT TRUE` en `public.clientes`.
--   2. Garantiza que al registrarse un nuevo cliente el valor por defecto sea `TRUE`.
--   3. Permite que el cliente autenticado consulte y actualice en tiempo real su preferencia `recibir_recordatorios_lavado`.
--   4. Crea la tabla `public.recordatorios_lavado` con soporte para Supabase Realtime (notificaciones In-App / Push
--      con deep linking hacia la pantalla de reserva `/solicitar`) y control de envíos.
--
-- REVERSIÓN (DOWN):
-- begin;
-- alter publication supabase_realtime drop table if exists public.recordatorios_lavado;
-- drop policy if exists hu39_recordatorios_lavado_update_propio on public.recordatorios_lavado;
-- drop policy if exists hu39_recordatorios_lavado_select_propio on public.recordatorios_lavado;
-- drop index if exists idx_recordatorios_lavado_user_no_leida;
-- drop index if exists idx_recordatorios_lavado_cliente_fecha;
-- drop table if exists public.recordatorios_lavado cascade;
-- drop policy if exists hu39_clientes_update_recordatorios on public.clientes;
-- drop policy if exists hu39_clientes_select_propio on public.clientes;
-- alter table public.clientes drop column if exists recibir_recordatorios_lavado;
-- notify pgrst, 'reload schema';
-- commit;
-- ============================================================
begin;

-- 1. Columna de preferencia en public.clientes (DEFAULT TRUE para nuevos registros)
alter table public.clientes
  add column if not exists recibir_recordatorios_lavado boolean not null default true;

update public.clientes
   set recibir_recordatorios_lavado = true
 where recibir_recordatorios_lavado is null;

alter table public.clientes
  alter column recibir_recordatorios_lavado set default true,
  alter column recibir_recordatorios_lavado set not null;

comment on column public.clientes.recibir_recordatorios_lavado is
  'HU39: Preferencia del cliente para recibir recordatorios predictivos de lavado según historial y clima local (true por defecto).';

-- 2. Políticas RLS en public.clientes para lectura y actualización en tiempo real desde la App Móvil
do $$
begin
  if exists (
    select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname = 'clientes'
       and c.relrowsecurity = true
  ) then
    drop policy if exists hu39_clientes_select_propio on public.clientes;
    create policy hu39_clientes_select_propio on public.clientes
      for select to authenticated
      using (user_id = auth.uid());

    drop policy if exists hu39_clientes_update_recordatorios on public.clientes;
    create policy hu39_clientes_update_recordatorios on public.clientes
      for update to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;
end $$;

grant select (recibir_recordatorios_lavado), update (recibir_recordatorios_lavado) on public.clientes to authenticated;
grant all on public.clientes to service_role;

-- 3. Tabla de recordatorios predictivos enviados (In-App Push + trazabilidad de envíos)
create table if not exists public.recordatorios_lavado (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  ultimo_servicio_id uuid references public.servicios(id) on delete set null,
  dias_promedio integer not null check (dias_promedio > 0),
  dias_desde_ultimo_lavado integer not null check (dias_desde_ultimo_lavado >= 0),
  clima_descripcion text,
  titulo text not null,
  mensaje text not null,
  ruta text not null default '/solicitar',
  leida boolean not null default false,
  enviado_email boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_recordatorios_lavado_cliente_fecha
  on public.recordatorios_lavado (cliente_id, created_at desc);

create index if not exists idx_recordatorios_lavado_user_no_leida
  on public.recordatorios_lavado (user_id, leida, created_at desc);

alter table public.recordatorios_lavado enable row level security;

drop policy if exists hu39_recordatorios_lavado_select_propio on public.recordatorios_lavado;
create policy hu39_recordatorios_lavado_select_propio on public.recordatorios_lavado
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists hu39_recordatorios_lavado_update_propio on public.recordatorios_lavado;
create policy hu39_recordatorios_lavado_update_propio on public.recordatorios_lavado
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, update (leida) on public.recordatorios_lavado to authenticated;
grant all on public.recordatorios_lavado to service_role;

-- 4. Publicación en Supabase Realtime para notificaciones In-App inmediatas
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
        from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'recordatorios_lavado'
    ) then
      alter publication supabase_realtime add table public.recordatorios_lavado;
    end if;
  end if;
end $$;

notify pgrst, 'reload schema';

commit;

