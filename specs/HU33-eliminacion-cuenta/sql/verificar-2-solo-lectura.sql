-- HU33 · Verificación de la migración 2 · SOLO LECTURA (una sentencia, un JSON, solo catálogo).
-- Córrela ANTES y DESPUÉS de la migración 2 y compara:
--   · fk_que_bloquean_auth: antes = las FK que impiden borrar el usuario; después = [] (vacío).
--   · fk_hacia_auth_users: después NO debe incluir las 7 columnas de la migración
--     (sí puede incluir aceptaciones_politica.user_id y los revisado_por).
--   · fk_entre_tablas_public: debe ser IDÉNTICA antes y después (PostgREST las usa para los joins).
select jsonb_build_object(
  'fk_que_bloquean_auth', public.fk_que_bloquean_auth(),
  'fk_hacia_auth_users',
    (select coalesce(jsonb_agg(jsonb_build_object(
        'tabla', c.conrelid::regclass::text, 'conname', c.conname,
        'columnas', (select array_agg(a.attname order by a.attnum) from pg_attribute a
                      where a.attrelid = c.conrelid and a.attnum = any (c.conkey)),
        'on_delete', case c.confdeltype when 'a' then 'NO ACTION' when 'r' then 'RESTRICT'
                       when 'c' then 'CASCADE' when 'n' then 'SET NULL' else 'SET DEFAULT' end
      ) order by c.conrelid::regclass::text, c.conname), '[]'::jsonb)
       from pg_constraint c
      where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
        and c.connamespace <> 'auth'::regnamespace),
  'fk_entre_tablas_public',
    (select coalesce(jsonb_agg(jsonb_build_object(
        'tabla', c.conrelid::regclass::text, 'conname', c.conname, 'definicion', pg_get_constraintdef(c.oid)
      ) order by c.conrelid::regclass::text, c.conname), '[]'::jsonb)
       from pg_constraint c
      where c.contype = 'f'
        and c.connamespace = 'public'::regnamespace
        and c.confrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace))
) as verificacion_hu33_2;
