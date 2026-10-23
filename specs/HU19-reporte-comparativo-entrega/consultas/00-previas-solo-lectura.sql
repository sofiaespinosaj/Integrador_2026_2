-- ============================================================
-- HU19 · CONSULTA PREVIA (SOLO LECTURA)   (NO EJECUTADA — la ejecuta Sofía)
-- T03/T04 · compuerta de las migraciones A, C y E (design §9.1).
--
-- Un único JSON, sin datos personales ni contenido de filas: solo conteos, nombres y hashes. No escribe nada.
-- Pega el resultado completo. Qué se mira:
--   · md5_cambiar_estado_servicio : md5 del cuerpo vigente (sin \r). Se espera el de HU18-C (3f92d5c3a909d5547f0c92fdc49bd372). Otra HU
--     (p. ej. lavaderos, HU20) puede haberla modificado en la base compartida aunque el repo no lo muestre: el guard de la migración E
--     se calcula con ESTE valor. Si es desconocido, se detiene la generación y se compara el cuerpo.
--   · md5_anonimizar_cuenta : md5 del cuerpo vigente de anonimizar_cuenta. Se espera el de HU15-D (el mismo que muestra
--     specs/HU15-reporte-estado-inicial/sql/D-verificar.sql). El guard de la migración C se calcula con ESTE valor.
--   · anonimizar_cuenta : firma y marcadores de HU15-D (reporte_hallazgos) y HU33 en su cuerpo; deben ser true.
--   · es425_en_uso / es426_en_uso : cuántas funciones de public mencionan cada código. es425 debe ser 1 (la función de estados) y es426 0.
--   · servicios_en_camino_regreso : cuántos servicios hay hoy en ese estado, cuántos sin final cerrada y cuántos sin reporte
--     comparativo (esta última cuenta es 0 mientras la tabla no exista). Con la migración E, los que no tengan reporte validado
--     solo se entregan con el bypass del administrador: la decisión del momento de E es tuya con este resultado.
--   · tablas y funciones de las guardias (HU13, HU15, HU18, notificaciones, administradores).
--   · notificaciones_tipo_check : definición vigente del CHECK de notificaciones.tipo (la migración D lo reconstruye).
--   · objetos_hu19_existentes : debe ser todo false/0 antes de ejecutar la migración A.
-- ============================================================
select jsonb_pretty(jsonb_build_object(
  'md5_cambiar_estado_servicio',
    (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio'),
  'md5_anonimizar_cuenta',
    (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = 'anonimizar_cuenta'),
  'anonimizar_cuenta', (
    select jsonb_build_object(
             'firma', pg_get_function_identity_arguments(p.oid),
             'retorno', pg_get_function_result(p.oid),
             'security_definer', p.prosecdef,
             'menciona_reporte_hallazgos', (p.prosrc like '%reporte_hallazgos%'),
             'menciona_inspecciones', (p.prosrc like '%inspecciones%'))
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'anonimizar_cuenta' limit 1),
  'es425_en_uso',
    (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosrc like '%ES425%'),
  'es426_en_uso',
    (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosrc like '%ES426%'),
  'servicios_en_camino_regreso',
    (select count(*) from public.servicios s where s.estado::text = 'en_camino_regreso'),
  'servicios_en_camino_regreso_sin_final_cerrada',
    (select count(*) from public.servicios s
      where s.estado::text = 'en_camino_regreso'
        and not exists (select 1 from public.inspecciones i
                         where i.servicio_id = s.id and i.tipo::text = 'final' and i.estado = 'cerrada')),
  'servicios_en_camino_regreso_sin_reporte_comparativo',
    -- Se evalúa por SQL dinámico: la tabla puede no existir todavía y una referencia directa fallaría al planificar la consulta.
    (case when to_regclass('public.reportes_comparativos') is null then 0
          else (xpath('/row/n/text()', query_to_xml(
                  'select count(*) as n from public.servicios s where s.estado::text = ''en_camino_regreso'' and not exists (select 1 from public.reportes_comparativos r where r.servicio_id = s.id)',
                  false, true, '')))[1]::text::int end),
  'tablas', jsonb_build_object(
    'inspecciones', (to_regclass('public.inspecciones') is not null),
    'inspeccion_fotos', (to_regclass('public.inspeccion_fotos') is not null),
    'inspeccion_excepciones', (to_regclass('public.inspeccion_excepciones') is not null),
    'reportes_estado_inicial', (to_regclass('public.reportes_estado_inicial') is not null),
    'reporte_hallazgos', (to_regclass('public.reporte_hallazgos') is not null),
    'notificaciones', (to_regclass('public.notificaciones') is not null),
    'administradores', (to_regclass('public.administradores') is not null),
    'historial_estados', (to_regclass('public.historial_estados') is not null)),
  'funciones', jsonb_build_object(
    'hu18_comparativo_final', (to_regprocedure('public.hu18_comparativo_final(uuid, text[])') is not null),
    'hu13_cerrar_inspeccion', (to_regprocedure('public.hu13_cerrar_inspeccion(uuid, uuid, text[], integer)') is not null),
    'es_conductor_de', (exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'es_conductor_de')),
    'es_admin', (exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'es_admin'))),
  'notificaciones_tipo_check',
    (select pg_get_constraintdef(c.oid) from pg_constraint c
      where c.conrelid = to_regclass('public.notificaciones') and c.conname = 'notificaciones_tipo_check'),
  'objetos_hu19_existentes', jsonb_build_object(
    'tabla_reportes_comparativos', (to_regclass('public.reportes_comparativos') is not null),
    'tabla_comparativo_angulos', (to_regclass('public.comparativo_angulos') is not null),
    'tabla_comparativo_diferencias', (to_regclass('public.comparativo_diferencias') is not null),
    'funciones_hu19', (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'hu19\_%'),
    'triggers_hu19', (select count(*) from pg_trigger g where not g.tgisinternal and g.tgname like 'hu19\_%'))
)) as resultado;
