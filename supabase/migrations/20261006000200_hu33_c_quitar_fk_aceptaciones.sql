-- HU33 · Migración 3 de 3 · Conservar la evidencia de aceptación sin vínculo con Auth.
-- Solo si legal elige la opción B (diagnóstico, pregunta 7). Reversa: sql/reversas/3-reversa-fk-aceptaciones.sql
begin;
do $$
declare r record;
begin
  for r in
    select c.conname, pg_get_constraintdef(c.oid) as definicion
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
     where c.conrelid = 'public.aceptaciones_politica'::regclass and c.contype = 'f'
       and c.confrelid = 'auth.users'::regclass and a.attname = 'user_id'
  loop
    raise notice 'HU33: se quita % (%)', r.conname, r.definicion;
    execute format('alter table public.aceptaciones_politica drop constraint %I', r.conname);
  end loop;
end $$;
commit;
