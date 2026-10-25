-- ============================================================
-- HU19 · VERIFICAR migración B2 (SOLO LECTURA)   (NO EJECUTADA — la ejecuta Sofía)
-- ============================================================
with f as (
  select p.oid, p.proname, p.prosrc, p.provolatile, p.prosecdef from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('hu19_porcentaje', 'hu19_confirmar_reporte', 'hu19_terminar_analisis')
),
r as (
  select jsonb_build_object(
    'las_tres_funciones_existen', (select count(*) = 3 from f),
    'porcentaje_es_immutable', (select bool_and(provolatile = 'i') from f where proname = 'hu19_porcentaje'),
    'confirmar_y_terminar_usan_hu19_porcentaje', (select bool_and(prosrc like '%hu19_porcentaje(%') from f where proname in ('hu19_confirmar_reporte', 'hu19_terminar_analisis')),
    'ya_no_llevan_la_formula_en_linea', (select bool_and(prosrc not like '%round(100.0%') from f where proname in ('hu19_confirmar_reporte', 'hu19_terminar_analisis')),
    'confirmar_y_terminar_siguen_security_definer', (select bool_and(prosecdef) from f where proname in ('hu19_confirmar_reporte', 'hu19_terminar_analisis')),
    'execute_solo_service_role',
      (select bool_and(has_function_privilege('service_role', f.oid, 'execute') and not has_function_privilege('anon', f.oid, 'execute')
                       and not has_function_privilege('authenticated', f.oid, 'execute')) from f),
    -- Comportamiento (no texto): la función da lo esperado en los bordes.
    'casos_basicos',
      (public.hu19_porcentaje(10, 1) = 90.0 and public.hu19_porcentaje(3, 1) = 66.7 and public.hu19_porcentaje(16, 15) = 6.3
       and public.hu19_porcentaje(4, 0) = 100.0 and public.hu19_porcentaje(2, 2) = 0.0 and public.hu19_porcentaje(0, 0) is null
       and public.hu19_porcentaje(null, 0) is null and public.hu19_porcentaje(2, 3) is null and public.hu19_porcentaje(2, -1) is null)
  ) as j
)
select jsonb_pretty(j || jsonb_build_object('todo_ok', (select bool_and(v::boolean) from jsonb_each_text(j) x(k, v)))) as resultado from r;
