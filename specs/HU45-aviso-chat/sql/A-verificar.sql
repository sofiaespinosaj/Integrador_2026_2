-- ============================================================
-- HU45 · A-verificar.sql — SOLO LECTURA (no modifica nada)
-- Lo ejecuta Sofía en el SQL Editor ANTES de la migración A (T-02) y
-- otra vez DESPUÉS (T-09). Devuelve UNA sola fila JSON (el editor solo muestra
-- el último resultado): pega esa fila completa. Solo hay definiciones y conteos.
-- ============================================================
select jsonb_pretty(jsonb_build_object(
  -- 1. Definición real de los dos CHECK de tipo
  'checks', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'tabla', c.conrelid::regclass::text,
             'nombre', c.conname,
             'definicion', pg_get_constraintdef(c.oid),
             -- 2. Tipos que la migración A extraerá (misma expresión que su comprobación)
             'tipos_extraidos', (
               select array_agg(t order by t)
               from (select distinct m[1] as t
                       from regexp_matches(pg_get_constraintdef(c.oid), '''([a-z_]+)''', 'g') as m) x)
           ) order by c.conname), '[]'::jsonb)
    from pg_constraint c
    where c.conname in ('documentos_legales_tipo_check', 'aceptaciones_politica_tipo_check')),
  -- 3. Aceptaciones por tipo (solo conteos)
  'aceptaciones_por_tipo', (
    select coalesce(jsonb_object_agg(tipo, n), '{}'::jsonb)
    from (select tipo, count(*) as n from public.aceptaciones_politica group by tipo) a),
  -- 4. Versiones publicadas (sin contenido)
  'documentos', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'tipo', tipo, 'version', version, 'slug', slug, 'activo', activo,
             'vigente_desde', vigente_desde) order by tipo, version), '[]'::jsonb)
    from public.documentos_legales),
  -- 5. ¿Existe ya chat o resumen_verificacion? (se espera 0 y 0)
  'ya_existen', jsonb_build_object(
    'documentos', (select count(*) from public.documentos_legales where tipo in ('chat', 'resumen_verificacion')),
    'aceptaciones', (select count(*) from public.aceptaciones_politica where tipo in ('chat', 'resumen_verificacion')))
)) as resultado;
