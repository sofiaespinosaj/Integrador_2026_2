-- ============================================================
-- HU33 · Tarea 1 · Consulta de SOLO LECTURA (una sola sentencia, un solo JSON)
--
-- Qué hace: lee el CATÁLOGO de Postgres de las tablas que la eliminación de cuenta
-- toca: columnas (nombre, tipo, longitud máxima, si admite NULL), CHECK, índices únicos,
-- triggers, toda FK hacia auth.users con su ON DELETE, y las columnas de cualquier tabla
-- pública que guarden ids de sesión de Didit.
-- NO lee filas de ninguna tabla, NO devuelve datos personales y NO escribe nada.
-- (Se agregó inspeccion_fotos a las 15 tablas pedidas: el inventario la nombra.)
--
-- Para qué: con su resultado se ajustan las migraciones y design.md ANTES de escribirlas.
-- Cómo usarla: pegar completa en el SQL Editor de Supabase, ejecutar y copiar la única
-- celda (columna diagnostico_hu33_c) de vuelta a Claude Code.
-- ============================================================
with
tablas(t) as (
  values ('clientes'), ('conductores'), ('vehiculos'), ('servicios'), ('mensajes'), ('pqrs'),
         ('pagos'), ('inspecciones'), ('inspeccion_fotos'), ('evidencias_lavado'),
         ('ubicaciones_conductor'), ('verificaciones_conductor'), ('verificaciones_rostro'),
         ('licencias_conduccion'), ('historial_estados'), ('aceptaciones_politica')
),
presentes as (
  select c.oid, c.relname
    from pg_class c
    join tablas on tablas.t = c.relname
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
),
columnas as (
  select k.table_name as tabla,
         jsonb_agg(jsonb_build_object(
           'col', k.column_name, 'tipo', k.data_type, 'udt', k.udt_name,
           'max_len', k.character_maximum_length, 'nulo', k.is_nullable)
           order by k.ordinal_position) as cols
    from information_schema.columns k
   where k.table_schema = 'public' and k.table_name in (select t from tablas)
   group by k.table_name
),
checks as (
  select p.relname as tabla, c.conname, pg_get_constraintdef(c.oid) as definicion
    from pg_constraint c
    join presentes p on p.oid = c.conrelid
   where c.contype = 'c'
),
unicos as (
  select i.tablename as tabla, i.indexname, i.indexdef
    from pg_indexes i
   where i.schemaname = 'public' and i.tablename in (select t from tablas)
     and i.indexdef ilike 'create unique index%'
),
disparadores as (
  select p.relname as tabla, g.tgname, pg_get_triggerdef(g.oid) as definicion
    from pg_trigger g
    join presentes p on p.oid = g.tgrelid
   where not g.tgisinternal
),
fk_hacia_auth as (
  select c.conrelid::regclass::text as tabla, c.conname,
         (select array_agg(a.attname order by a.attnum)
            from pg_attribute a where a.attrelid = c.conrelid and a.attnum = any (c.conkey)) as columnas,
         case c.confdeltype
           when 'a' then 'NO ACTION' when 'r' then 'RESTRICT' when 'c' then 'CASCADE'
           when 'n' then 'SET NULL'  when 'd' then 'SET DEFAULT'
         end as on_delete
    from pg_constraint c
   where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
     and c.connamespace <> 'auth'::regnamespace
),
columnas_didit as (
  select k.table_name as tabla, k.column_name as col, k.data_type as tipo, k.is_nullable as nulo
    from information_schema.columns k
   where k.table_schema = 'public'
     and (k.column_name ilike '%didit%' or k.column_name ilike '%session%')
)
select jsonb_build_object(
  'tablas_ausentes',
    (select coalesce(jsonb_agg(t order by t), '[]'::jsonb)
       from tablas where t not in (select relname from presentes)),
  'columnas',
    (select coalesce(jsonb_agg(jsonb_build_object('tabla', c.tabla, 'columnas', c.cols) order by c.tabla), '[]'::jsonb)
       from columnas c),
  'checks',
    (select coalesce(jsonb_agg(to_jsonb(x) order by x.tabla, x.conname), '[]'::jsonb) from checks x),
  'indices_unicos',
    (select coalesce(jsonb_agg(to_jsonb(x) order by x.tabla, x.indexname), '[]'::jsonb) from unicos x),
  'triggers',
    (select coalesce(jsonb_agg(to_jsonb(x) order by x.tabla, x.tgname), '[]'::jsonb) from disparadores x),
  'fk_hacia_auth_users',
    (select coalesce(jsonb_agg(to_jsonb(x) order by x.tabla, x.conname), '[]'::jsonb) from fk_hacia_auth x),
  'columnas_con_ids_de_didit',
    (select coalesce(jsonb_agg(to_jsonb(x) order by x.tabla, x.col), '[]'::jsonb) from columnas_didit x)
) as diagnostico_hu33_c;
