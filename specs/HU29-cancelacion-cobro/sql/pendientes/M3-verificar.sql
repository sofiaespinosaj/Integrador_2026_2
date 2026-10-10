-- HU29 · Verificación de la migración 3 (solo lectura). Un único JSON; ok = true en todo.
select jsonb_build_object(
  'authenticated_sin_execute', not has_function_privilege('authenticated', 'public.cancelar_servicio(uuid)', 'EXECUTE'),
  'anon_sin_execute',          not has_function_privilege('anon',          'public.cancelar_servicio(uuid)', 'EXECUTE'),
  'public_sin_execute',        not has_function_privilege('public',        'public.cancelar_servicio(uuid)', 'EXECUTE'),
  'sigue_existiendo',          to_regprocedure('public.cancelar_servicio(uuid)') is not null,
  'definicion_intacta_md5',    (select md5(replace(p.prosrc, E'\r', '')) = '246ceac25c5869890fca9c8a2b2a97ac'
                                 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cancelar_servicio'),
  'nuevas_funciones_para_service_role',
      has_function_privilege('service_role', 'public.cancelar_servicio_cliente(uuid, uuid, boolean, boolean, numeric)', 'EXECUTE')
      and has_function_privilege('service_role', 'public.cotizar_cancelacion_servicio(uuid, uuid)', 'EXECUTE')
) as m3_verificacion;
