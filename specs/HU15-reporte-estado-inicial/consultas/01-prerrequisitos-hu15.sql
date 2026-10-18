-- HU15 · Consulta de SOLO LECTURA (NO EJECUTADA — la corre Sofía). Un único JSON, sin datos personales ni rutas ni ids.
-- Responde a tres preguntas antes de ejecutar las migraciones:
--   1. ¿inspecciones.tipo tiene el valor 'inicial' y inspecciones.estado admite 'cerrada'? (de eso depende hu15_crear_reporte)
--   2. ¿Cuál es el md5 REAL de anonimizar_cuenta? (prerrequisito de la migración D) y el de cambiar_estado_servicio (migración C).
--   3. ¿Qué hay hoy en las tablas del reporte? (debe decir que no existen antes de ejecutar la migración A)
select jsonb_pretty(jsonb_build_object(
  -- Valores del enum de inspecciones.tipo, en orden. Esperado: incluye "inicial".
  'valores_tipo_inspeccion', (
    select coalesce(jsonb_agg(e.enumlabel::text order by e.enumsortorder), '[]'::jsonb)
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid and c.relname = 'inspecciones' and c.relnamespace = 'public'::regnamespace
      join pg_enum e on e.enumtypid = a.atttypid
     where a.attname = 'tipo' and not a.attisdropped),
  -- CHECK de inspecciones.estado y del cierre (de la migración A de HU13). Esperado: estado in ('en_curso','cerrada').
  'checks_estado_inspeccion', (
    select coalesce(jsonb_agg(jsonb_build_object('nombre', k.conname::text, 'definicion', pg_get_constraintdef(k.oid)) order by k.conname::text), '[]'::jsonb)
      from pg_constraint k
     where k.conrelid = 'public.inspecciones'::regclass and k.conname::text in ('inspecciones_estado_check', 'inspecciones_cierre_check')),
  -- Conteo por tipo y estado (sin ids). Ya sabemos que hay 1 inicial cerrada; aquí se confirma que 'cerrada' existe de verdad.
  'conteo_por_tipo_y_estado', (
    select coalesce(jsonb_agg(jsonb_build_object('tipo', x.tipo, 'estado', x.estado, 'n', x.n) order by x.tipo, x.estado), '[]'::jsonb)
      from (select i.tipo::text as tipo, i.estado::text as estado, count(*) as n from public.inspecciones i group by 1, 2) x),
  -- md5 del cuerpo SIN \r de las dos funciones compartidas que HU15 cambia.
  'md5_anonimizar_cuenta', (
    select md5(replace(p.prosrc, E'\r', '')) from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = 'anonimizar_cuenta'),
  'md5_anonimizar_cuenta_esperado_en_la_guardia_de_D', '37b2d1cf778a4222445e05f3a69840a8',
  'md5_cambiar_estado_servicio', (
    select md5(replace(p.prosrc, E'\r', '')) from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio'),
  'md5_cambiar_estado_servicio_esperado_en_la_guardia_de_C', '61bc7d8169dbe53d675c8dc7a5ae5de6',
  -- ¿Existen ya las tablas del reporte? Esperado antes de la migración A: ambas null.
  'tablas_del_reporte', jsonb_build_object(
    'reportes_estado_inicial', to_regclass('public.reportes_estado_inicial')::text,
    'reporte_hallazgos', to_regclass('public.reporte_hallazgos')::text)
)) as prerrequisitos_hu15;
