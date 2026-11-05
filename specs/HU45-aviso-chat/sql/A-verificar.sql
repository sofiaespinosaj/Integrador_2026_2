-- ============================================================
-- HU45 · A-verificar.sql — SOLO LECTURA (no modifica nada)
-- Lo ejecuta Sofía en el SQL Editor ANTES de la migración A (T-02) y
-- otra vez DESPUÉS (T-09). Pega el resultado: solo hay definiciones y conteos,
-- ningún dato personal.
-- ============================================================

-- 1. Definición real de los dos CHECK de tipo
select conrelid::regclass as tabla, conname, pg_get_constraintdef(oid) as definicion
from pg_constraint
where conname in ('documentos_legales_tipo_check', 'aceptaciones_politica_tipo_check')
order by conname;

-- 2. Tipos que la migración A extraerá de esas definiciones (misma expresión que usa la comprobación)
select c.conname,
       (select array_agg(t order by t)
          from (select distinct m[1] as t
                  from regexp_matches(pg_get_constraintdef(c.oid), '''([a-z_]+)''', 'g') as m) x) as tipos_extraidos
from pg_constraint c
where c.conname in ('documentos_legales_tipo_check', 'aceptaciones_politica_tipo_check')
order by c.conname;

-- 3. Aceptaciones por tipo (solo conteos)
select tipo, count(*) as aceptaciones
from public.aceptaciones_politica
group by tipo
order by tipo;

-- 4. Versiones publicadas de cada documento (no se trae el contenido)
select tipo, version, slug, activo, vigente_desde
from public.documentos_legales
order by tipo, version;

-- 5. ¿Ya existe algo de 'chat' o 'resumen_verificacion'? (se espera 0 en ambas)
select
  (select count(*) from public.documentos_legales  where tipo in ('chat', 'resumen_verificacion')) as documentos,
  (select count(*) from public.aceptaciones_politica where tipo in ('chat', 'resumen_verificacion')) as aceptaciones;
