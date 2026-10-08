-- ============================================================
-- HU09 · Fase 0 (segunda consulta, para el diseño) · SOLO LECTURA (una sentencia, un JSON)
--
-- Qué hace: lee catálogo de Postgres (privilegios, funciones, columnas y enums). NO devuelve
-- filas de personas, ids ni nombres de archivos. NO escribe nada.
-- Para qué (decisiones P2, P4 y P6 de Sofía): confirmar que ninguna función expuesta fija
-- variables de transacción, qué privilegios de DELETE/TRUNCATE tiene la app, cómo valida la
-- base al conductor y qué hace anonimizar_cuenta con el historial.
-- Cómo usarla: pegar completa en el SQL Editor y copiar la única celda (diagnostico_hu09_b).
-- ============================================================
select jsonb_build_object(
  'privilegios_tablas',
    (select coalesce(jsonb_agg(jsonb_build_object('tabla', t.tabla, 'rol', r.rol, 'privilegios', (
        select coalesce(jsonb_agg(p order by p), '[]'::jsonb)
          from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p
         where has_table_privilege(r.rol, 'public.' || t.tabla, p))) order by t.tabla, r.rol), '[]'::jsonb)
       from (values ('servicios'), ('historial_estados')) t(tabla)
       cross join (values ('anon'), ('authenticated'), ('service_role')) r(rol)),

  'duenos_de_funciones',
    (select coalesce(jsonb_agg(jsonb_build_object('funcion', p.proname, 'dueno', p.proowner::regrole::text)
              order by p.proname), '[]'::jsonb)
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.proname in ('cancelar_servicio', 'es_usuario_app', 'registrar_cambio_estado')),

  'funciones_publicas_que_usan_set_config',
    (select coalesce(jsonb_agg(jsonb_build_object(
              'funcion', p.proname,
              'ejecuta_anon', has_function_privilege('anon', p.oid, 'execute'),
              'ejecuta_authenticated', has_function_privilege('authenticated', p.oid, 'execute')
            ) order by p.proname), '[]'::jsonb)
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.prosrc ilike '%set_config%'),

  'funciones_que_mencionan_historial_estados',
    (select coalesce(jsonb_agg(p.proname order by p.proname), '[]'::jsonb)
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.prosrc ilike '%historial_estados%'),

  'politicas_de_otras_tablas_que_mencionan_historial_estados',
    (select coalesce(jsonb_agg(jsonb_build_object('tabla', pp.tablename, 'politica', pp.policyname)), '[]'::jsonb)
       from pg_policies pp
      where pp.schemaname = 'public' and pp.tablename <> 'historial_estados'
        and (coalesce(pp.qual, '') ilike '%historial_estados%' or coalesce(pp.with_check, '') ilike '%historial_estados%')),

  'funciones_del_conductor',
    (select coalesce(jsonb_agg(jsonb_build_object('nombre', p.proname, 'definicion', pg_get_functiondef(p.oid))
              order by p.proname), '[]'::jsonb)
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.proname in ('es_conductor_verificado', 'mi_conductor_id', 'es_conductor_de', 'anonimizar_cuenta')),

  'columnas_conductores',
    (select coalesce(jsonb_agg(jsonb_build_object('columna', c.column_name, 'tipo', c.udt_name, 'nullable', c.is_nullable,
              'default', c.column_default) order by c.ordinal_position), '[]'::jsonb)
       from information_schema.columns c
      where c.table_schema = 'public' and c.table_name = 'conductores'
        and (c.column_name ilike '%verific%' or c.column_name ilike '%disponib%' or c.column_name ilike '%cuenta%'
             or c.column_name in ('id', 'user_id'))),

  'enums_relacionados',
    (select coalesce(jsonb_object_agg(t.typname, t.valores), '{}'::jsonb) from (
       select ty.typname, jsonb_agg(e.enumlabel order by e.enumsortorder) valores
         from pg_type ty join pg_enum e on e.enumtypid = ty.oid
        where ty.typnamespace = 'public'::regnamespace
          and ty.typname in ('estado_verificacion', 'estado_conductor', 'estado_cuenta')
        group by ty.typname) t)
) as diagnostico_hu09_b;
