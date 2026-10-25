-- ============================================================
-- HU19 · VERIFICAR migración C (SOLO LECTURA)   (NO EJECUTADA — la ejecuta Sofía)
-- El cuerpo de la función se identifica por su md5 (no por texto). Pega el resultado completo.
-- ============================================================
with f as (
  select p.prosrc, md5(replace(p.prosrc, E'\r', '')) as md5, p.prosecdef
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'anonimizar_cuenta'
),
r as (
  select jsonb_build_object(
    'existe_una_sola', (select count(*) = 1 from f),
    'md5_vigente', (select md5 from f),
    'md5_es_el_de_la_migracion_C', (select md5 = 'fc42536a878f76cf4f600656282f1131' from f),
    'sigue_security_definer', (select prosecdef from f),
    'conserva_lo_de_hu15_y_hu33', (select prosrc like '%reporte_hallazgos%' and prosrc like '%verificaciones_rostro%' and prosrc like '%ANONIMIZAR_SIN_INICIAR%' from f),
    'anonimiza_los_textos_de_hu19', (select prosrc like '%comparativo_diferencias%' and prosrc like '%reportes_comparativos%' and prosrc like '%comentario_conductor%' and prosrc like '%comentario_cliente%' from f),
    'no_anonimiza_el_motivo_de_resolucion', (select prosrc not like '%motivo_resolucion%' from f)
  ) as j
)
select jsonb_pretty(j || jsonb_build_object('todo_ok', (select bool_and(v::boolean) from jsonb_each_text(j) x(k, v) where k <> 'md5_vigente'))) as resultado from r;
