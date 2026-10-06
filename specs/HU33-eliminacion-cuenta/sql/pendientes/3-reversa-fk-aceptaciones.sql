-- HU33 · Reversa de la migración 3. NOT VALID: no revisa filas con UUID huérfano. NO está en supabase/migrations/.
begin;
alter table public.aceptaciones_politica
  add constraint aceptaciones_politica_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete cascade not valid;
commit;
