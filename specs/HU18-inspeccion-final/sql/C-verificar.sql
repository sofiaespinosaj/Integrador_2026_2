-- HU18 · C · VERIFICACIÓN (SOLO LECTURA, un JSON)   (NO EJECUTADA — la ejecuta Sofía)
-- Se ejecuta DESPUÉS de supabase/migrations/20261021000200_hu18_c_candado_es425.sql. Esperado: "todo_ok": true
-- SOLO INFORMA sobre los servicios en en_camino_regreso: no es una condición de éxito (la compuerta es consultas/00-previas-solo-lectura.sql).
-- El comportamiento (ES425 para el conductor sin final cerrada; el admin con motivo pasa; idempotencia) lo prueba prueba-ejecutable.sql (E40–E47).
select jsonb_build_object(
  'md5_sin_cr', (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p
                  where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio'),
  'security_definer', (select p.prosecdef from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio'),
  'config', (select p.proconfig::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio'),
  'filas_matriz', (select count(*) from public.transiciones_estado),
  'hash_matriz', (select md5(string_agg(t.origen::text || '>' || t.destino::text || ':' || t.rol || ':' || t.requiere_motivo::text, ','
                                        order by t.origen, t.destino, t.rol collate "C")) from public.transiciones_estado t),
  -- SOLO INFORMA (no entra en todo_ok): servicios que hoy están en camino de regreso sin una final cerrada. El conductor no podrá entregarlos
  -- hasta cerrarla; el admin sí, con motivo.
  'servicios_en_camino_regreso', (select count(*) from public.servicios s where s.estado::text = 'en_camino_regreso'),
  'servicios_en_camino_regreso_sin_final_cerrada', (select count(*) from public.servicios s
     where s.estado::text = 'en_camino_regreso'
       and not exists (select 1 from public.inspecciones i where i.servicio_id = s.id and i.tipo::text = 'final' and i.estado = 'cerrada')),
  'todo_ok',
      (select md5(replace(p.prosrc, E'\r', '')) = '3f92d5c3a909d5547f0c92fdc49bd372' from pg_proc p
        where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio')
  and (select p.prosecdef and p.proconfig::text like '%pg_temp%' and position('ES424' in p.prosrc) > 0 and position('ES425' in p.prosrc) > 0
         from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio')
  and (select has_function_privilege('service_role', p.oid, 'execute')
              and not has_function_privilege('anon', p.oid, 'execute')
              and not has_function_privilege('authenticated', p.oid, 'execute')
         from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio')
  -- La matriz no cambió: 86 filas, el mismo hash de su forma canónica y el conductor sigue entrando a en_camino_lavadero solo desde inspeccion_inicial.
  and (select count(*) = 86 from public.transiciones_estado)
  and (select md5(string_agg(t.origen::text || '>' || t.destino::text || ':' || t.rol || ':' || t.requiere_motivo::text, ','
                             order by t.origen, t.destino, t.rol collate "C")) = 'b4ec1fd26c3f510886b1175a90ef7af2' from public.transiciones_estado t)
  and (select count(*) = 1 from public.transiciones_estado t where t.rol = 'conductor' and t.destino::text = 'en_camino_lavadero')
) as verificacion_c;
