-- ============================================================
-- HU44 · MIGRACIÓN A de 2 · tabla fotos_perfil   (NO EJECUTADA — la ejecuta Sofía)
-- Independiente de B. El backend necesita A y B antes de aceptar la primera foto de perfil.
--
-- Qué hace: crea public.fotos_perfil (una fila por usuario con la RUTA de su foto en el bucket privado perfiles-fotos; nunca una URL).
-- Seguridad: RLS activa SIN políticas y sin permisos para public/anon/authenticated; solo service_role (el backend) lee y escribe.
--   El CHECK obliga a que la ruta tenga el formato <user_id>/<uuid>.jpg Y que el primer tramo sea el propio user_id: nadie (ni un
--   error del backend) puede apuntar la foto de una persona a la ruta de otra.
-- No toca clientes, conductores, foto_perfil_url (queda sin usar), triggers ni funciones (HU33, HU40, HU19 intactas).
-- Reversa: sql/A-reversa.sql. Verificación: sql/A-verificar.sql (un JSON con "todo_ok": true).
-- ============================================================
begin;

do $$
begin
  if to_regclass('auth.users') is null then
    raise exception 'HU44-A: no existe auth.users. No se aplicó nada.';
  end if;
  if to_regclass('public.fotos_perfil') is not null then
    raise exception 'HU44-A: public.fotos_perfil ya existe. No se aplicó nada (revisar si es esta misma migración).';
  end if;
end $$;

create table public.fotos_perfil (
  user_id        uuid        primary key references auth.users (id) on delete cascade,
  rol            text        not null check (rol in ('cliente', 'conductor')),
  ruta           text        not null,
  actualizada_at timestamptz not null default now(),
  constraint fotos_perfil_ruta_formato check (
        ruta ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]jpg$'
    and split_part(ruta, '/', 1) = user_id::text
  )
);

comment on table public.fotos_perfil is
  'HU44. Ruta (nunca URL) de la foto de perfil en el bucket privado perfiles-fotos. Una fila por usuario. Solo service_role.';
comment on column public.fotos_perfil.ruta is
  'Ruta opaca <user_id>/<uuid>.jpg dentro de perfiles-fotos. El primer tramo es siempre el user_id (CHECK).';

alter table public.fotos_perfil enable row level security;   -- sin políticas: ninguna fila es visible para anon/authenticated

revoke all on public.fotos_perfil from public, anon, authenticated;
grant select, insert, update, delete on public.fotos_perfil to service_role;

commit;
