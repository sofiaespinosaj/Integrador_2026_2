-- ============================================================
-- HU33 · MIGRACIÓN 4 (c) · quitar la FK lavaderos.usuario_id → auth.users   (NO EJECUTADA — la ejecuta Sofía)
--
-- Por qué: la eliminación de cuenta (iniciar_eliminacion, 20261006000000_hu33_a_cuenta.sql:315-319) se detiene con {"error":"ESQUEMA_NO_LISTO"}
-- mientras fk_que_bloquean_auth() (mismo archivo, :240-251) devuelva alguna FK hacia auth.users con ON DELETE NO ACTION o RESTRICT. La consulta
-- de diagnóstico (specs/HU18-inspeccion-final/consultas/02-diagnostico-esquema-hu33.sql, ejecutada por Sofía) dio:
--   fk_que_bloquean_auth() = ["lavaderos.usuario_id"]   — una FK con ON DELETE NO ACTION, creada DESPUÉS de la migración 2 de HU33
--   (el snapshot de HU33 specs/HU33-eliminacion-cuenta/sql/pendientes/fk-antes.json no la lista). Mientras exista, NINGUNA cuenta puede
--   eliminarse en esa base, no solo las de dueños de lavadero.
-- Qué hace (el cambio mínimo, igual que la migración 2 de HU33 con sus 7 columnas): QUITA la FK. La columna lavaderos.usuario_id queda como
--   uuid simple, con sus datos intactos; si la cuenta del dueño se elimina, el uuid queda huérfano (ya no apunta a nadie), que es la regla de HU33
--   («UUID huérfano», design de HU33). NO cambia filas, NO cambia fk_que_bloquean_auth, bloqueo_cuenta, iniciar_eliminacion ni anonimizar_cuenta.
-- Guardia: se detiene si lavaderos.usuario_id no existe o no es uuid, si NO hay exactamente UNA FK de esa columna hacia auth.users, o si su
--   definición no es exactamente «FOREIGN KEY (usuario_id) REFERENCES auth.users(id)» (NO ACTION). Así no quita una FK distinta de la vista.
-- Verificación: specs/HU33-eliminacion-cuenta/sql/verificar-lavaderos-solo-lectura.sql · Reversa: specs/HU33-eliminacion-cuenta/sql/reversas/lavaderos-reversa.sql
-- Aviso obligatorio al equipo: quien haya hecho lavaderos (HU37 / HU07) y HU33 (specs/HU18-inspeccion-final/avisos-equipo.md, aviso 8).
-- ============================================================
begin;

do $$
declare
  v_tipo  text;
  v_n     integer;
  v_nom   text;
  v_def   text;
  v_extra text[];
begin
  select format_type(a.atttypid, a.atttypmod) into v_tipo
    from pg_attribute a
   where a.attrelid = 'public.lavaderos'::regclass and a.attname = 'usuario_id' and not a.attisdropped;
  if v_tipo is distinct from 'uuid' then
    raise exception 'lavaderos.usuario_id no existe o no es uuid (%): no se continúa', v_tipo;
  end if;

  select count(*), min(c.conname::text), min(pg_get_constraintdef(c.oid))
    into v_n, v_nom, v_def
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
   where c.contype = 'f' and c.conrelid = 'public.lavaderos'::regclass
     and c.confrelid = 'auth.users'::regclass and a.attname = 'usuario_id';
  if v_n <> 1 then
    raise exception 'Se esperaba exactamente UNA FK de lavaderos.usuario_id hacia auth.users y hay %: no se continúa', v_n;
  end if;
  if v_def is distinct from 'FOREIGN KEY (usuario_id) REFERENCES auth.users(id)' then
    raise exception 'La FK % no tiene la definición esperada (%): no se continúa', v_nom, v_def;
  end if;

  raise notice 'HU33: se quita lavaderos.% (%)', v_nom, v_def;
  execute format('alter table public.lavaderos drop constraint %I', v_nom);

  -- Si queda otra FK que bloquee, se informa (no se detiene: la decisión sería de Sofía).
  v_extra := public.fk_que_bloquean_auth();
  if cardinality(v_extra) > 0 then
    raise notice 'HU33: quedan FK hacia auth.users que bloquean la eliminación: %', array_to_string(v_extra, ', ');
  end if;
end $$;

commit;
