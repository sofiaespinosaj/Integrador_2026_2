-- HU33 · REVERSA de la migración 4 (c) «quitar la FK lavaderos.usuario_id»   (NO EJECUTADA — la ejecuta Sofía)
-- Recrea la FK exactamente como estaba: FOREIGN KEY (usuario_id) REFERENCES auth.users(id) (ON DELETE NO ACTION), con el nombre por defecto de
-- PostgreSQL `lavaderos_usuario_id_fkey` (si el notice de la migración mostró otro nombre, ajustarlo aquí). NO está en supabase/migrations/.
-- Se NIEGA a ejecutarse si hay filas que la violarían (un usuario_id que ya no existe en auth.users: por ejemplo, tras eliminar la cuenta de
-- un dueño de lavadero) y si ya existe una FK de esa columna. Si la reversa se aplica, la eliminación de cuenta vuelve a responder ESQUEMA_NO_LISTO.
begin;

do $$
declare
  v_huerfanas bigint;
begin
  if exists (select 1 from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
              where c.contype = 'f' and c.conrelid = 'public.lavaderos'::regclass and c.confrelid = 'auth.users'::regclass
                and a.attname = 'usuario_id') then
    raise exception 'lavaderos.usuario_id ya tiene una FK hacia auth.users: no se hace nada';
  end if;
  select count(*) into v_huerfanas
    from public.lavaderos l
   where l.usuario_id is not null and not exists (select 1 from auth.users u where u.id = l.usuario_id);
  if v_huerfanas > 0 then
    raise exception 'Hay % lavaderos con usuario_id que ya no existe en auth.users: la FK no se puede recrear', v_huerfanas;
  end if;
end $$;

alter table public.lavaderos
  add constraint lavaderos_usuario_id_fkey foreign key (usuario_id) references auth.users(id);

commit;
