-- HU13 · B · VERIFICACIÓN (solo lectura, un JSON). Esperado: "todo_ok": true
-- El comportamiento (inmutabilidad, cascadas, idempotencia) lo prueba prueba-ejecutable.sql (BEGIN … ROLLBACK).
select jsonb_build_object(
  'triggers', (
    select coalesce(jsonb_agg(g.tgname || ':' || g.tgenabled order by g.tgname), '[]'::jsonb)
    from pg_trigger g
    where g.tgrelid in ('public.inspecciones'::regclass, 'public.inspeccion_fotos'::regclass) and g.tgname like 'hu13\_%'),
  'funciones', (
    select coalesce(jsonb_agg(jsonb_build_object(
        'nombre', p.proname, 'security_definer', p.prosecdef, 'search_path', p.proconfig,
        'md5_sin_cr', md5(replace(p.prosrc, E'\r', '')),
        'execute_anon', has_function_privilege('anon', p.oid, 'execute'),
        'execute_authenticated', has_function_privilege('authenticated', p.oid, 'execute'),
        'execute_service_role', has_function_privilege('service_role', p.oid, 'execute')) order by p.proname), '[]'::jsonb)
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'hu13\_%'),
  'todo_ok',
      (select count(*) = 8 from pg_trigger g
        where g.tgrelid in ('public.inspecciones'::regclass, 'public.inspeccion_fotos'::regclass)
          and g.tgname in ('hu13_inspeccion_ins', 'hu13_inspeccion_upd', 'hu13_inspeccion_del', 'hu13_inspeccion_trunc',
                           'hu13_foto_ins', 'hu13_foto_upd', 'hu13_foto_del', 'hu13_foto_trunc')
          and g.tgenabled = 'O')
  and (select count(*) = 9 from pg_proc p where p.pronamespace = 'public'::regnamespace
        and p.proname in ('hu13_inspeccion_antes_insert', 'hu13_inspeccion_antes_update', 'hu13_inspeccion_antes_delete',
                          'hu13_foto_antes_insert', 'hu13_foto_antes_update', 'hu13_foto_antes_delete',
                          'hu13_bloquear_truncate', 'hu13_registrar_toma', 'hu13_cerrar_inspeccion'))
  and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'hu13\_%'
                    and (p.prosecdef or coalesce(p.proconfig::text, '') not like '%pg_temp%'))
  and (select bool_and(has_function_privilege('service_role', p.oid, 'execute')
                       and not has_function_privilege('anon', p.oid, 'execute')
                       and not has_function_privilege('authenticated', p.oid, 'execute'))
         from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('hu13_registrar_toma', 'hu13_cerrar_inspeccion'))
) as verificacion_b;
