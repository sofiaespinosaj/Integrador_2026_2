-- ============================================================
-- HU33 · Migración 2 de 3 · Quitar FK hacia auth.users (7 columnas)
-- Requiere la migración 1. Reversa: sql/pendientes/2-reversa-fk-auth.sql.
-- ESTE ARCHIVO ESTÁ EN sql/pendientes/ A PROPÓSITO: se copia a supabase/migrations/ solo en la puerta T17
-- (con el aviso al equipo hecho), para que un supabase db push no pueda ejecutarlo antes.
-- ============================================================
begin;
do $$
declare r record; extra text[];
begin
  for r in
    select c.conrelid::regclass::text as tabla, c.conname, a.attname,
           pg_get_constraintdef(c.oid) as definicion
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
      join (values ('clientes','user_id'),('conductores','user_id'),('servicios','cancelado_por'),
                   ('historial_estados','cambiado_por'),('mensajes','remitente_id'),
                   ('pqrs','usuario_id'),('evidencias_lavado','subido_por')) v(t, col)
        on c.conrelid = ('public.' || v.t)::regclass and a.attname = v.col
     where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
  loop
    raise notice 'HU33: se quita % % (%)', r.tabla, r.conname, r.definicion;
    execute format('alter table %s drop constraint %I', r.tabla, r.conname);
  end loop;

  -- Si queda otra FK no prevista, se informa: la eliminación responderá ESQUEMA_NO_LISTO.
  extra := public.fk_que_bloquean_auth();
  if cardinality(extra) > 0 then
    raise notice 'HU33: quedan FK hacia auth.users NO previstas (hay que decidir qué hacer): %', array_to_string(extra, ', ');
  end if;
end $$;
commit;
