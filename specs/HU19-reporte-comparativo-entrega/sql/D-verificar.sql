-- ============================================================
-- HU19 · VERIFICAR migración D (SOLO LECTURA)   (NO EJECUTADA — la ejecuta Sofía)
-- Devuelve un JSON con cada comprobación y `todo_ok`. Pega el resultado completo.
-- Nota: B-verificar.sql solo conoce las funciones de la B; después de ejecutar la D su comprobación `no_hay_otras_funciones_hu19` ya no aplica.
-- ============================================================
with esperadas(firma) as (
  values
    ('public.hu19_responder_reporte(uuid, uuid, text, text, jsonb)'),
    ('public.hu19_resolver_desacuerdo(uuid, uuid, text)'),
    ('public.hu19_senal_cobro(uuid)'),
    ('public.hu19_metricas_servicio(uuid)')
),
info as (
  select e.firma, to_regprocedure(e.firma) as oid from esperadas e
),
check_def as (
  select pg_get_constraintdef(c.oid) as def
    from pg_constraint c where c.conrelid = 'public.notificaciones'::regclass and c.conname = 'notificaciones_tipo_check'
),
r as (
  select jsonb_build_object(
    'funciones_existen',
      (select bool_and(i.oid is not null) from info i),
    'todas_security_definer',
      (select bool_and(p.prosecdef) from info i join pg_proc p on p.oid = i.oid),
    'search_path_fijo',
      (select bool_and(coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=public, pg_temp%') from info i join pg_proc p on p.oid = i.oid),
    'execute_solo_service_role',
      (select bool_and(has_function_privilege('service_role', i.oid, 'execute') and not has_function_privilege('anon', i.oid, 'execute')
                       and not has_function_privilege('authenticated', i.oid, 'execute')) from info i where i.oid is not null),
    -- Las de lectura son «stable»; las de escritura, no.
    'lecturas_son_stable',
      (select bool_and(p.provolatile = 's') from info i join pg_proc p on p.oid = i.oid where i.firma like '%senal_cobro%' or i.firma like '%metricas_servicio%'),
    'escrituras_no_son_stable',
      (select bool_and(p.provolatile = 'v') from info i join pg_proc p on p.oid = i.oid where i.firma like '%responder%' or i.firma like '%resolver%'),
    'sqlstates_propios',
      (select bool_and(p.prosrc ~ 'errcode = ''H19') from info i join pg_proc p on p.oid = i.oid where i.firma like '%responder%' or i.firma like '%resolver%'),
    'sin_sqlstate_ajeno',
      (select count(*) = 0 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'hu19\_%' and p.prosrc ~ 'errcode = ''(H13|H15|H180|H181|ES4)'),
    'tablas_de_otras_hu_no_modificadas',
      (select count(*) = 0 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'hu19\_%'
          and p.prosrc ~* '(update|insert into|delete from)\s+public\.(inspecciones|inspeccion_fotos|inspeccion_excepciones|reportes_estado_inicial|reporte_hallazgos|servicios|notificaciones|historial_estados|administradores)\y'),
    -- El CHECK de notificaciones.tipo admite los tres de HU15 y los cuatro de HU19, y nada más.
    'check_notificaciones_siete_tipos',
      (select (select count(*) from regexp_matches(def, '''([a-z_]+)''', 'g')) = 7
              and def like '%reporte_enviado%' and def like '%reporte_no_aceptado%' and def like '%reporte_aceptado%'
              and def like '%comparativo_confirmado%' and def like '%comparativo_validado%'
              and def like '%comparativo_desacuerdo%' and def like '%comparativo_resuelto%' from check_def),
    -- La señal de cobro devuelve las siete columnas del contrato con HU21, en orden.
    'senal_cobro_columnas',
      (select pg_get_function_result(i.oid) like 'TABLE(servicio_id uuid, reporte_estado text, reporte_resuelto_at timestamp with time zone, vehiculo_entregado_at timestamp with time zone, entregado_por_rol text, entregado_por_bypass boolean, cobro_habilitado boolean)'
         from info i where i.firma like '%senal_cobro%'),
    -- Servicio inexistente ⇒ UNA fila «sin_reporte» y cobro deshabilitado (nunca error).
    'senal_cobro_servicio_inexistente',
      (select count(*) = 1 and bool_and(s.reporte_estado = 'sin_reporte') and bool_and(s.cobro_habilitado = false) and bool_and(s.entregado_por_bypass is null)
         from public.hu19_senal_cobro(gen_random_uuid()) s),
    'metricas_servicio_inexistente',
      (select public.hu19_metricas_servicio(gen_random_uuid()) = jsonb_build_object('reporte_id', null))
  ) as j
)
select jsonb_pretty(j || jsonb_build_object('todo_ok', (select bool_and(v::boolean) from jsonb_each_text(j) x(k, v)))) as resultado from r;
