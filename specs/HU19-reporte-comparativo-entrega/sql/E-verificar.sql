-- ============================================================
-- HU19 · VERIFICAR migración E (SOLO LECTURA)   (NO EJECUTADA — la ejecuta Sofía)
-- Informa el md5 vigente de cambiar_estado_servicio (sin \r), si es el de HU18-C o el de la E, si el bloque ES426 está presente, que ES424 y ES425
-- siguen, y que la matriz transiciones_estado conserva sus 86 filas y su hash. Pega el resultado completo.
-- ============================================================
with f as (
  select p.prosrc, md5(replace(p.prosrc, E'\r', '')) as md5
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio'
),
m as (
  -- La misma forma canónica que usa HU18-C/verificar (hash esperado b4ec1fd26c3f510886b1175a90ef7af2).
  select count(*) as filas, md5(string_agg(t.origen::text || '>' || t.destino::text || ':' || t.rol || ':' || t.requiere_motivo::text, ','
                                           order by t.origen, t.destino, t.rol collate "C")) as hash
    from public.transiciones_estado t
),
r as (
  select jsonb_build_object(
    'md5_vigente', (select md5 from f),
    'es_el_de_la_E', (select md5 = '71d0e921a83cc5483a44b6212035aa7a' from f),
    'era_el_de_hu18_c', (select md5 = '3f92d5c3a909d5547f0c92fdc49bd372' from f),
    'tiene_bloque_es426', (select prosrc like '%ES426%' and prosrc like '%reporte_comparativo_no_validado%' from f),
    'conserva_es424', (select prosrc like '%ES424%' from f),
    'conserva_es425', (select prosrc like '%ES425%' from f),
    'es426_va_despues_de_es425', (select position('ES426' in prosrc) > position('ES425' in prosrc) from f),
    'es426_va_antes_de_la_asignacion', (select position('ES426' in prosrc) < position('if v_asignacion then' in prosrc) from f),
    'security_definer_y_permisos',
      (select p.prosecdef and has_function_privilege('service_role', p.oid, 'execute')
              and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')
         from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio'),
    'matriz_filas', (select filas from m),
    'matriz_86_filas', (select filas = 86 from m),
    'matriz_hash', (select hash from m),
    'matriz_hash_igual_a_hu18', (select hash = 'b4ec1fd26c3f510886b1175a90ef7af2' from m)
  ) as j
)
select jsonb_pretty(j || jsonb_build_object('todo_ok',
  (j ->> 'es_el_de_la_E')::boolean and (j ->> 'tiene_bloque_es426')::boolean and (j ->> 'conserva_es424')::boolean and (j ->> 'conserva_es425')::boolean
  and (j ->> 'es426_va_despues_de_es425')::boolean and (j ->> 'es426_va_antes_de_la_asignacion')::boolean
  and (j ->> 'security_definer_y_permisos')::boolean and (j ->> 'matriz_86_filas')::boolean and (j ->> 'matriz_hash_igual_a_hu18')::boolean)) as resultado from r;
