-- HU18 · B · VERIFICACIÓN (SOLO LECTURA, un JSON)   (NO EJECUTADA — la ejecuta Sofía)
-- Se ejecuta DESPUÉS de supabase/migrations/20261021000100_hu18_b_funciones.sql. Esperado: "todo_ok": true
-- Comprueba que las 4 funciones existen con su firma, son SECURITY DEFINER, tienen search_path fijo y SOLO service_role puede
-- ejecutarlas (permisos EFECTIVOS, no solo los listados). No escribe nada. El comportamiento lo cubre sql/prueba-ejecutable.sql.
with f(firma) as (
  values ('public.hu18_registrar_excepcion(uuid, text, text, uuid, text[], text[], integer)'),
         ('public.hu18_retirar_excepcion(uuid, uuid, uuid)'),
         ('public.hu18_cerrar_inspeccion_final(uuid, uuid, text[], text[], integer, integer)'),
         ('public.hu18_comparativo_final(uuid, text[])')
), info as (
  select f.firma,
         to_regprocedure(f.firma) as oid_fn,
         p.prosecdef,
         p.provolatile::text as volatilidad,
         pg_get_function_result(p.oid) as devuelve,
         coalesce(array_to_string(p.proconfig, ','), '') as config,
         has_function_privilege('anon', p.oid, 'EXECUTE') as anon_ejecuta,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_ejecuta,
         has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_ejecuta
    from f left join pg_proc p on p.oid = to_regprocedure(f.firma)
)
select jsonb_build_object(
  'funciones', (select jsonb_agg(jsonb_build_object(
                  'firma', i.firma, 'existe', (i.oid_fn is not null), 'security_definer', i.prosecdef, 'volatilidad', i.volatilidad,
                  'devuelve', i.devuelve, 'config', i.config,
                  'anon', i.anon_ejecuta, 'authenticated', i.authenticated_ejecuta, 'service_role', i.service_role_ejecuta)
                  order by i.firma) from info i),
  'otras_hu18_inesperadas', (
    select coalesce(jsonb_agg(p.proname::text order by p.proname::text), '[]'::jsonb)
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname like 'hu18\_%'
       and p.proname not in ('hu18_registrar_excepcion', 'hu18_retirar_excepcion', 'hu18_cerrar_inspeccion_final', 'hu18_comparativo_final',
                             'hu18_excepcion_antes_insert', 'hu18_excepcion_antes_update', 'hu18_excepcion_antes_delete',
                             'hu18_bloquear_truncate', 'hu18_inspeccion_final_antes_update')),
  'todo_ok',
      (select count(*) = 4 and bool_and(i.oid_fn is not null) from info i)
  -- SECURITY DEFINER con search_path fijo a public, pg_temp.
  and (select bool_and(i.prosecdef and i.config like '%search_path=public, pg_temp%') from info i)
  -- Solo service_role ejecuta.
  and (select bool_and(i.service_role_ejecuta and not i.anon_ejecuta and not i.authenticated_ejecuta) from info i)
  -- La de lectura es de solo lectura (stable) y devuelve las 6 columnas esperadas.
  and (select i.volatilidad = 's' and i.devuelve like 'TABLE(servicio_id uuid, angulo text, foto_inicial_id uuid, foto_final_id uuid, excepcion_motivo text, resultado text)'
         from info i where i.firma like '%hu18_comparativo_final%')
  -- Las demás devuelven jsonb.
  and (select bool_and(i.devuelve = 'jsonb') from info i where i.firma not like '%hu18_comparativo_final%')
  -- Lo de HU13 sigue intacto: la firma que invoca el cierre de HU18.
  and (to_regprocedure('public.hu13_cerrar_inspeccion(uuid, uuid, text[], integer)') is not null)
) as resultado;
