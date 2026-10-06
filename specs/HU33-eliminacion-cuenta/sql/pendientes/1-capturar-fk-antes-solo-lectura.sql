-- ============================================================
-- HU33 · T17 · PASO PREVIO a la migración 2 · SOLO LECTURA (una sentencia, un JSON, solo catálogo)
--
-- Por qué: la migración 2 quita 7 claves foráneas hacia auth.users. Para poder deshacerlo EXACTAMENTE
-- (mismo nombre, mismas columnas, misma regla ON DELETE) hay que guardar cómo están HOY. El SQL Editor de
-- Supabase no siempre muestra los RAISE NOTICE de la migración, así que se captura aquí, antes.
-- Qué hacer: ejecutar, copiar la única celda (columna fk_antes_de_la_migracion_2) y guardarla (por ejemplo
-- pegándola en specs/HU33-eliminacion-cuenta/sql/pendientes/fk-antes.json). Con ella se ajusta la reversa 2
-- si algún nombre o regla no coincide con lo que trae por omisión.
-- No lee filas de ninguna tabla y no escribe nada.
-- ============================================================
select jsonb_build_object(
  'fk_a_quitar',
    (select coalesce(jsonb_agg(jsonb_build_object(
        'tabla', c.conrelid::regclass::text,
        'conname', c.conname,
        'columna', a.attname,
        'definicion', pg_get_constraintdef(c.oid)
      ) order by c.conrelid::regclass::text, c.conname), '[]'::jsonb)
       from pg_constraint c
       join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
       join (values ('clientes', 'user_id'), ('conductores', 'user_id'), ('servicios', 'cancelado_por'),
                    ('historial_estados', 'cambiado_por'), ('mensajes', 'remitente_id'),
                    ('pqrs', 'usuario_id'), ('evidencias_lavado', 'subido_por')) v(t, col)
         on c.conrelid = ('public.' || v.t)::regclass and a.attname = v.col
      where c.contype = 'f' and c.confrelid = 'auth.users'::regclass),
  'fk_que_bloquean_auth_hoy', public.fk_que_bloquean_auth()
) as fk_antes_de_la_migracion_2;
