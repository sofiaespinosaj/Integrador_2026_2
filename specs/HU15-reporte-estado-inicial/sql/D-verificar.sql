-- HU15 · D · VERIFICACIÓN (solo lectura, un JSON). Esperado: "todo_ok": true
-- El comportamiento se comprueba con npm run test:hu33 (107/107), que ejecuta anonimizar_cuenta de verdad.
select jsonb_build_object(
  'md5_sin_cr', (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p
                  where p.pronamespace = 'public'::regnamespace and p.proname = 'anonimizar_cuenta'),
  'todo_ok',
      (select md5(replace(p.prosrc, E'\r', '')) = '3c000832dcf552bcc03964e0c754a449' from pg_proc p
        where p.pronamespace = 'public'::regnamespace and p.proname = 'anonimizar_cuenta')
  and (select p.prosecdef and p.proconfig::text like '%pg_temp%' and position('reporte_hallazgos' in p.prosrc) > 0
         and position('reportes_estado_inicial' in p.prosrc) > 0
         from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'anonimizar_cuenta')
) as verificacion_d;
