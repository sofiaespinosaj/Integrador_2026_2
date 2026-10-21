-- ============================================================
-- HU18 · CONSULTA PREVIA (SOLO LECTURA)   (NO EJECUTADA — la ejecuta Sofía)
-- T04 · compuerta de la tarea T09 y de la migración C (RH18-59, CA-38).
--
-- Un único JSON, sin datos personales ni contenido de filas: solo conteos, nombres y hashes. No escribe nada.
-- Pega el resultado completo. Qué se mira:
--   · servicios_en_camino_regreso / ..._sin_final_cerrada : cuántos servicios hay hoy en ese estado y cuántos NO tienen una
--     inspección final cerrada. Si el segundo número es mayor que 0, esos servicios se terminan antes de ejecutar la migración C o
--     se entregan con el bypass del admin (D4). La migración C NO se detiene por esto: la decisión es tuya con este resultado.
--   · es425_en_uso : cuántas funciones de public mencionan «ES425». Debe ser 0.
--   · md5_cambiar_estado_servicio : debe ser 665474b64b768d8cf14ca31db1d02ed2 (cuerpo de HU15-C, sin \r) o el de HU18.
--   · tipo_inspeccion : tipo de la columna y, si es enum, sus valores. Debe incluir «final».
--   · columnas_inspecciones : las columnas de `inspecciones`. Deben estar correcciones_cliente y observaciones_conductor
--     (las pone en NULL anonimizar_cuenta; el trigger de la migración A las exceptúa). Si aparece updated_at, la migración A se
--     detiene (hay que revisar el trigger antes).
--   · funciones_hu13 / es_conductor_de : lo que la migración A y B necesitan.
--   · objetos_hu18_existentes : debe ser todo false/0 antes de ejecutar A.
-- ============================================================
select jsonb_pretty(jsonb_build_object(
  'servicios_en_camino_regreso',
    (select count(*) from public.servicios s where s.estado::text = 'en_camino_regreso'),
  'servicios_en_camino_regreso_sin_final_cerrada',
    (select count(*) from public.servicios s
      where s.estado::text = 'en_camino_regreso'
        and not exists (select 1 from public.inspecciones i
                         where i.servicio_id = s.id and i.tipo::text = 'final' and i.estado = 'cerrada')),
  'es425_en_uso',
    (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosrc like '%ES425%'),
  'md5_cambiar_estado_servicio',
    (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio'),
  'tipo_inspeccion', (
    select jsonb_build_object(
             'tipo_de_dato', format_type(a.atttypid, a.atttypmod),
             'es_enum', (t.typtype = 'e'),
             'valores', (select coalesce(jsonb_agg(e.enumlabel::text order by e.enumsortorder), '[]'::jsonb)
                           from pg_enum e where e.enumtypid = a.atttypid))
      from pg_attribute a join pg_type t on t.oid = a.atttypid
     where a.attrelid = 'public.inspecciones'::regclass and a.attname = 'tipo' and not a.attisdropped),
  'columnas_inspecciones',
    (select coalesce(jsonb_agg(c.column_name::text order by c.ordinal_position), '[]'::jsonb)
       from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'inspecciones'),
  'inspecciones_finales_existentes',
    (select count(*) from public.inspecciones i where i.tipo::text = 'final'),
  'funciones_hu13', jsonb_build_object(
    'hu13_cerrar_inspeccion', (to_regprocedure('public.hu13_cerrar_inspeccion(uuid, uuid, text[], integer)') is not null),
    'hu13_registrar_toma',
      (to_regprocedure('public.hu13_registrar_toma(uuid, text, uuid, text, jsonb, boolean, jsonb, integer)') is not null)),
  'es_conductor_de',
    (select jsonb_build_object('existe', true, 'security_definer', p.prosecdef)
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'es_conductor_de' limit 1),
  'es_admin_existe',
    (exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'es_admin')),
  'objetos_hu18_existentes', jsonb_build_object(
    'tabla_inspeccion_excepciones', (to_regclass('public.inspeccion_excepciones') is not null),
    'funciones_hu18', (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'hu18\_%'),
    'triggers_hu18', (select count(*) from pg_trigger g where not g.tgisinternal and g.tgname like 'hu18\_%'))
)) as resultado;
