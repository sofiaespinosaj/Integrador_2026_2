-- ============================================================
-- HU19 · VERIFICAR migración A (SOLO LECTURA)   (NO EJECUTADA — la ejecuta Sofía)
-- Devuelve un JSON con cada comprobación y `todo_ok`. Pega el resultado completo.
-- ============================================================
with t as (
  select unnest(array['reportes_comparativos', 'comparativo_angulos', 'comparativo_diferencias']) as tabla
),
fk as (
  select c.conrelid::regclass::text as tabla, c.conname, c.confrelid::regclass::text as destino, c.confdeltype as borrado
    from pg_constraint c
   where c.contype = 'f' and c.conrelid in ('public.reportes_comparativos'::regclass, 'public.comparativo_angulos'::regclass, 'public.comparativo_diferencias'::regclass)
),
r as (
  select jsonb_build_object(
    'tablas_existen',
      (select count(*) = 3 from t where to_regclass('public.' || t.tabla) is not null),
    'rls_activa_sin_politicas',
      (select bool_and(c.relrowsecurity) and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename in (select tabla from t))
         from pg_class c where c.oid in ('public.reportes_comparativos'::regclass, 'public.comparativo_angulos'::regclass, 'public.comparativo_diferencias'::regclass)),
    -- Solo service_role: SELECT, INSERT y UPDATE (sin DELETE, TRUNCATE ni nada para anon/authenticated/public).
    'permisos_service_role_exactos',
      (select count(*) = 9 from information_schema.role_table_grants g
        where g.table_schema = 'public' and g.table_name in (select tabla from t) and g.grantee = 'service_role' and g.privilege_type in ('SELECT', 'INSERT', 'UPDATE')),
    'sin_otros_privilegios',
      (select count(*) = 0 from information_schema.role_table_grants g
        where g.table_schema = 'public' and g.table_name in (select tabla from t)
          and not (g.grantee = 'service_role' and g.privilege_type in ('SELECT', 'INSERT', 'UPDATE'))
          and g.grantee <> 'postgres'),
    'triggers_12',
      (select count(*) = 12 from pg_trigger g where not g.tgisinternal and g.tgname like 'hu19\_%'),
    'funciones_de_trigger_sin_execute_publico',
      (select bool_and(not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute'))
         from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'hu19\_%\_antes\_%' or p.proname = 'hu19_bloquear_truncate')),
    'ayudante_solo_service_role',
      (select has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')
         from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'hu19_columnas_cambiadas'),
    -- FK: cascada hacia servicios/inspecciones/fotos/reporte/ángulo; SIN acción de borrado (a = NO ACTION) hacia HU15; ninguna hacia auth.users.
    'fk_cascada_correctas',
      (select bool_and(borrado = 'c') from fk where destino in ('servicios', 'inspecciones', 'inspeccion_fotos', 'reportes_comparativos', 'comparativo_angulos')),
    'fk_hacia_hu15_sin_accion_de_borrado',
      (select count(*) = 2 and bool_and(borrado = 'a') from fk where destino in ('reportes_estado_inicial', 'reporte_hallazgos')),
    'ninguna_fk_a_auth',
      (select count(*) = 0 from fk where destino like 'auth.%'),
    'check_base_un_solo_sentido',
      -- Postgres guarda la definición normalizada (con paréntesis de más): se compara sin paréntesis ni espacios repetidos.
      (select regexp_replace(pg_get_constraintdef(c.oid), '[()\s]+', ' ', 'g') ilike '%reporte_inicial_id IS NOT NULL OR sin_base_preexistentes%'
         from pg_constraint c where c.conname = 'reportes_comparativos_base_ck'),
    'unico_por_servicio',
      (select count(*) = 1 from pg_constraint c where c.conname = 'reportes_comparativos_servicio_uq'),
    'unico_angulo_por_reporte',
      (select count(*) = 1 from pg_constraint c where c.conname = 'comparativo_angulos_reporte_angulo_uq'),
    'sin_sqlstate_ajeno',
      (select count(*) = 0 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'hu19\_%' and p.prosrc ~ 'errcode = ''(H13|H15|H180|H181)')
  ) as j
)
select jsonb_pretty(j || jsonb_build_object('todo_ok', (select bool_and(v::boolean) from jsonb_each_text(j) x(k, v)))) as resultado from r;
