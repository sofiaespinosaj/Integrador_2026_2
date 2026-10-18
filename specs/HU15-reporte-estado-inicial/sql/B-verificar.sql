-- HU15 · B · VERIFICACIÓN (solo lectura, un JSON). Esperado: "todo_ok": true
-- El comportamiento (terminal, cascada, idempotencia, reclamo) lo prueba prueba-ejecutable.sql (BEGIN … ROLLBACK).
select jsonb_build_object(
  'triggers', (
    select coalesce(jsonb_agg(g.tgname::text || ':' || g.tgenabled::text order by g.tgname::text), '[]'::jsonb)
      from pg_trigger g
     where g.tgrelid in ('public.reportes_estado_inicial'::regclass, 'public.reporte_hallazgos'::regclass) and g.tgname::text like 'hu15\_%'),
  'funciones', (
    select coalesce(jsonb_agg(jsonb_build_object(
        'nombre', p.proname::text, 'security_definer', p.prosecdef, 'config', p.proconfig::text,
        'md5_sin_cr', md5(replace(p.prosrc, E'\r', '')),
        'execute_public', has_function_privilege('public', p.oid, 'execute'),
        'execute_anon', has_function_privilege('anon', p.oid, 'execute'),
        'execute_authenticated', has_function_privilege('authenticated', p.oid, 'execute'),
        'execute_service_role', has_function_privilege('service_role', p.oid, 'execute')) order by p.proname::text), '[]'::jsonb)
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname::text like 'hu15\_%'),
  'todo_ok',
      (select count(*) = 8 from pg_trigger g
        where g.tgrelid in ('public.reportes_estado_inicial'::regclass, 'public.reporte_hallazgos'::regclass)
          and g.tgname::text in ('hu15_reporte_ins', 'hu15_reporte_upd', 'hu15_reporte_del', 'hu15_reporte_trunc',
                                 'hu15_hallazgo_ins', 'hu15_hallazgo_upd', 'hu15_hallazgo_del', 'hu15_hallazgo_trunc')
          and g.tgenabled = 'O')
  and (select count(*) = 14 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname::text like 'hu15\_%')
  -- Todas con search_path = public, pg_temp.
  and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname::text like 'hu15\_%'
                    and coalesce(p.proconfig::text, '') not like '%pg_temp%')
  -- Las 7 del backend: SECURITY DEFINER y SOLO service_role ejecuta.
  and (select count(*) = 7 and bool_and(p.prosecdef
            and has_function_privilege('service_role', p.oid, 'execute')
            and not has_function_privilege('anon', p.oid, 'execute')
            and not has_function_privilege('authenticated', p.oid, 'execute')
            and not has_function_privilege('public', p.oid, 'execute'))
         from pg_proc p where p.pronamespace = 'public'::regnamespace
          and p.proname::text in ('hu15_crear_reporte', 'hu15_reclamar_reporte', 'hu15_agregar_hallazgos_ia', 'hu15_terminar_analisis',
                                  'hu15_enviar_reporte', 'hu15_responder_reporte', 'hu15_ajustar_reporte'))
  -- Las 7 de trigger: nadie de la app las ejecuta.
  and (select count(*) = 7 and bool_and(not has_function_privilege('anon', p.oid, 'execute')
            and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('public', p.oid, 'execute'))
         from pg_proc p where p.pronamespace = 'public'::regnamespace
          and p.proname::text in ('hu15_reporte_antes_insert', 'hu15_reporte_antes_update', 'hu15_reporte_antes_delete',
                                  'hu15_hallazgo_antes_insert', 'hu15_hallazgo_antes_update', 'hu15_hallazgo_antes_delete',
                                  'hu15_bloquear_truncate'))
  -- Los candados de HU13 siguen donde estaban.
  and (select count(*) = 8 from pg_trigger g
        where g.tgrelid in ('public.inspecciones'::regclass, 'public.inspeccion_fotos'::regclass) and g.tgname::text like 'hu13\_%' and g.tgenabled = 'O')
) as verificacion_b;
