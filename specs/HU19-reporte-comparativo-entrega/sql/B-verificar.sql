-- ============================================================
-- HU19 · VERIFICAR migración B (SOLO LECTURA)   (NO EJECUTADA — la ejecuta Sofía)
-- Devuelve un JSON con cada comprobación y `todo_ok`. Pega el resultado completo.
-- ============================================================
with esperadas(firma) as (
  values
    ('public.hu19_es_conductor_del(uuid, uuid)'),
    ('public.hu19_crear_reporte(uuid, text[], boolean)'),
    ('public.hu19_reclamar_reporte(uuid, integer, integer)'),
    ('public.hu19_liberar_reclamo(uuid)'),
    ('public.hu19_sumar_consumo(uuid, integer, integer)'),
    ('public.hu19_registrar_angulo(uuid, text, jsonb, integer, integer, text)'),
    ('public.hu19_fallar_angulo(uuid, text, integer, integer)'),
    ('public.hu19_terminar_analisis(uuid, text, text, text, text)'),
    ('public.hu19_hallazgo_enlazable(uuid, text, uuid)'),
    ('public.hu19_recalcular_marca(uuid, uuid)'),
    ('public.hu19_auditar_diferencia(uuid, uuid, text, text, uuid, text)'),
    ('public.hu19_agregar_diferencia(uuid, text, uuid, text, uuid, text)'),
    ('public.hu19_marcar_angulo(uuid, text, uuid, text)'),
    ('public.hu19_marcar_angulos_sin_diferencias(uuid, uuid)'),
    ('public.hu19_confirmar_reporte(uuid, uuid)'),
    ('public.hu19_sugerir_preexistentes(uuid)'),
    ('public.hu19_pares_reporte(uuid)'),
    ('public.hu19_pendientes_de_creacion(integer)')
),
info as (
  select e.firma, to_regprocedure(e.firma) as oid from esperadas e
),
r as (
  select jsonb_build_object(
    'funciones_existen',
      (select bool_and(i.oid is not null) from info i),
    'todas_security_definer',
      (select bool_and(p.prosecdef) from info i join pg_proc p on p.oid = i.oid),
    'search_path_fijo',
      (select bool_and(coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=public, pg_temp%') from info i join pg_proc p on p.oid = i.oid),
    -- EXECUTE solo para service_role (ni public, ni anon, ni authenticated).
    'execute_solo_service_role',
      (select bool_and(has_function_privilege('service_role', i.oid, 'execute') and not has_function_privilege('anon', i.oid, 'execute')
                       and not has_function_privilege('authenticated', i.oid, 'execute')) from info i where i.oid is not null),
    'no_hay_otras_funciones_hu19',
      (select count(*) = 0 from pg_proc p
        where p.pronamespace = 'public'::regnamespace and p.proname like 'hu19\_%'
          and p.proname not like 'hu19\_%\_antes\_%' and p.proname not in ('hu19_bloquear_truncate', 'hu19_columnas_cambiadas')
          and p.oid not in (select oid from info where oid is not null)),
    'sqlstates_propios',
      (select bool_and(p.prosrc ~ 'errcode = ''H19') from info i join pg_proc p on p.oid = i.oid where i.firma like '%auditar%' or i.firma like '%confirmar%' or i.firma like '%crear_reporte%'),
    'sin_sqlstate_ajeno',
      (select count(*) = 0 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'hu19\_%' and p.prosrc ~ 'errcode = ''(H13|H15|H180|H181|ES4)'),
    'tablas_de_otras_hu_no_modificadas',
      (select count(*) = 0 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'hu19\_%'
          and p.prosrc ~* '(update|insert into|delete from)\s+public\.(inspecciones|inspeccion_fotos|inspeccion_excepciones|reportes_estado_inicial|reporte_hallazgos|servicios)\y')
  ) as j
)
select jsonb_pretty(j || jsonb_build_object('todo_ok', (select bool_and(v::boolean) from jsonb_each_text(j) x(k, v)))) as resultado from r;
