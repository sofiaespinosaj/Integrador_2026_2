-- ============================================================
-- HU33 · Puerta T04 (junto con la migración 1) · Consulta de SOLO LECTURA (un solo JSON)
--
-- Qué hace: lee solo el CATÁLOGO de Postgres. NO lee filas de ninguna tabla, NO devuelve
-- datos personales y NO escribe nada.
-- Qué trae:
--   · las etiquetas de TODOS los enums públicos (estado_pago, estado_pqrs, estado_servicio,
--     estado_conductor, estado_verificacion…), que las funciones comparan por texto;
--   · lo que quedó fuera del JSON de T01 por el límite de tamaño del mensaje: los índices únicos
--     de las demás tablas, TODAS las FK hacia auth.users con su ON DELETE y las columnas de
--     cualquier tabla pública que guarden ids de sesión de Didit.
-- Cómo usarla: pegar completa en el SQL Editor de Supabase y copiar la única celda
-- (columna diagnostico_hu33_d) de vuelta a Claude Code.
-- La verificación previa de la migración 1 repite la comprobación de etiquetas, así que
-- esta consulta sirve para saber qué falta ANTES de ejecutarla.
-- ============================================================
select jsonb_build_object(
  'enums',
    (select coalesce(jsonb_agg(jsonb_build_object(
              'enum', t.typname,
              'etiquetas', (select jsonb_agg(e.enumlabel order by e.enumsortorder)
                              from pg_enum e where e.enumtypid = t.oid)
            ) order by t.typname), '[]'::jsonb)
       from pg_type t
      where t.typnamespace = 'public'::regnamespace and t.typtype = 'e'),

  'etiquetas_que_comparan_las_funciones',
    (select coalesce(jsonb_agg(jsonb_build_object('enum', v.e, 'etiqueta', v.l, 'existe', exists (
              select 1 from pg_enum x join pg_type t on t.oid = x.enumtypid
               where t.typnamespace = 'public'::regnamespace and t.typname = v.e and x.enumlabel = v.l)
            ) order by v.e, v.l), '[]'::jsonb)
       from (values
         ('estado_pago', 'pendiente'),
         ('estado_pqrs', 'abierto'), ('estado_pqrs', 'en_proceso'),
         ('estado_pqrs', 'resuelto'), ('estado_pqrs', 'cerrado'),
         ('estado_servicio', 'solicitado'), ('estado_servicio', 'conductor_asignado'),
         ('estado_servicio', 'en_camino_recogida'), ('estado_servicio', 'inspeccion_inicial'),
         ('estado_servicio', 'en_camino_lavadero'), ('estado_servicio', 'en_lavadero'),
         ('estado_servicio', 'lavado_en_proceso'), ('estado_servicio', 'lavado_terminado'),
         ('estado_servicio', 'en_camino_regreso'), ('estado_servicio', 'vehiculo_entregado'),
         ('estado_servicio', 'servicio_finalizado'), ('estado_servicio', 'cancelado'),
         ('estado_conductor', 'bloqueado')
       ) as v(e, l)),

  'fk_hacia_auth_users',
    (select coalesce(jsonb_agg(jsonb_build_object(
              'tabla', c.conrelid::regclass::text,
              'conname', c.conname,
              'columnas', (select array_agg(a.attname order by a.attnum)
                             from pg_attribute a where a.attrelid = c.conrelid and a.attnum = any (c.conkey)),
              'on_delete', case c.confdeltype
                when 'a' then 'NO ACTION' when 'r' then 'RESTRICT' when 'c' then 'CASCADE'
                when 'n' then 'SET NULL'  when 'd' then 'SET DEFAULT' end
            ) order by c.conrelid::regclass::text, c.conname), '[]'::jsonb)
       from pg_constraint c
      where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
        and c.connamespace <> 'auth'::regnamespace),

  'indices_unicos_de_las_demas_tablas',
    (select coalesce(jsonb_agg(jsonb_build_object(
              'tabla', i.tablename, 'indexname', i.indexname, 'indexdef', i.indexdef
            ) order by i.tablename, i.indexname), '[]'::jsonb)
       from pg_indexes i
      where i.schemaname = 'public'
        and i.tablename in ('pqrs', 'servicios', 'ubicaciones_conductor', 'vehiculos',
                            'verificaciones_conductor', 'verificaciones_rostro')
        and i.indexdef ilike 'create unique index%'),

  'columnas_con_ids_de_didit',
    (select coalesce(jsonb_agg(jsonb_build_object(
              'tabla', k.table_name, 'col', k.column_name, 'tipo', k.data_type, 'nulo', k.is_nullable
            ) order by k.table_name, k.column_name), '[]'::jsonb)
       from information_schema.columns k
      where k.table_schema = 'public'
        and (k.column_name ilike '%didit%' or k.column_name ilike '%session%'))
) as diagnostico_hu33_d;
