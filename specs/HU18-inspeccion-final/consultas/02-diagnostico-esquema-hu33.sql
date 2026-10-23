-- ============================================================
-- HU18 · DIAGNÓSTICO DE ESQUEMA HU33 (SOLO LECTURA, un JSON)   (NO EJECUTADA — la ejecuta Sofía)
-- Por qué: en prueba-ejecutable.sql el caso E60 sale «omitida» porque public.iniciar_eliminacion devolvió {"error":"ESQUEMA_NO_LISTO"}.
-- Esa respuesta sale de supabase/migrations/20261006000000_hu33_a_cuenta.sql:315-319: `v_fk := fk_que_bloquean_auth();
-- if cardinality(v_fk) > 0 then return {error: ESQUEMA_NO_LISTO}`. fk_que_bloquean_auth (mismo archivo, :240-251) devuelve toda FK hacia
-- auth.users con ON DELETE NO ACTION o RESTRICT, o cualquier FK de clientes y conductores (aunque sea CASCADE), salvo
-- verificaciones_conductor.revisado_por, verificaciones_rostro.revisado_por y aceptaciones_politica.user_id.
-- Esta consulta NO escribe nada: reproduce esa condición y dice QUÉ FK falta por quitar y cómo está la base respecto a HU33.
-- Comparar con la migración 2 de HU33 (20261006000100_hu33_b_quitar_fk_auth.sql), que quita 7 FK: clientes.user_id, conductores.user_id,
-- servicios.cancelado_por, historial_estados.cambiado_por, mensajes.remitente_id, pqrs.usuario_id, evidencias_lavado.subido_por.
-- ============================================================
select jsonb_pretty(jsonb_build_object(
  -- (1) El resultado exacto de la función que decide ESQUEMA_NO_LISTO (si es [] la causa NO es esta condición).
  'fk_que_bloquean_auth', to_jsonb(public.fk_que_bloquean_auth()),
  -- (2) TODA FK hacia auth.users hoy, con su acción de borrado (a = NO ACTION, r = RESTRICT, c = CASCADE, n = SET NULL, d = SET DEFAULT).
  'fk_hacia_auth_users', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'tabla', c.conrelid::regclass::text, 'columna', a.attname::text, 'constraint', c.conname::text,
             'on_delete', c.confdeltype::text,
             'bloquea_segun_hu33', (c.confdeltype in ('a', 'r') or c.conrelid in ('public.clientes'::regclass, 'public.conductores'::regclass))
                                    and (c.conrelid::regclass::text, a.attname::text) not in
                                        (('verificaciones_conductor', 'revisado_por'), ('verificaciones_rostro', 'revisado_por'), ('aceptaciones_politica', 'user_id'))
           ) order by c.conrelid::regclass::text, a.attname::text), '[]'::jsonb)
      from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
     where c.contype = 'f' and c.confrelid = 'auth.users'::regclass),
  -- (3) Las 7 columnas que debía quitar la migración 2 de HU33: ¿cuáles siguen con FK hacia auth.users?
  'columnas_de_la_migracion_2_que_aun_tienen_fk', (
    select coalesce(jsonb_agg(v.t || '.' || v.col order by v.t), '[]'::jsonb)
      from (values ('clientes','user_id'),('conductores','user_id'),('servicios','cancelado_por'),('historial_estados','cambiado_por'),
                   ('mensajes','remitente_id'),('pqrs','usuario_id'),('evidencias_lavado','subido_por')) v(t, col)
     where exists (select 1 from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
                    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
                      and c.conrelid = ('public.' || v.t)::regclass and a.attname = v.col)),
  -- (4) FK hacia auth.users que NO están en la lista de la migración 2 (candidatas a ser la «no prevista»).
  'fk_no_previstas_en_la_migracion_2', (
    select coalesce(jsonb_agg(c.conrelid::regclass::text || '.' || a.attname::text order by c.conrelid::regclass::text), '[]'::jsonb)
      from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
     where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
       and (c.conrelid::regclass::text, a.attname::text) not in
           (('clientes','user_id'),('conductores','user_id'),('servicios','cancelado_por'),('historial_estados','cambiado_por'),
            ('mensajes','remitente_id'),('pqrs','usuario_id'),('evidencias_lavado','subido_por'))),
  -- (5) ¿Están las funciones y tablas de HU33 y su cuerpo vigente? (md5 sin \r; 37b2d1cf… = HU33 original, 3c000832… = HU15-D)
  'funciones_hu33', (
    select coalesce(jsonb_object_agg(p.proname::text, md5(replace(p.prosrc, E'\r', ''))), '{}'::jsonb)
      from pg_proc p where p.pronamespace = 'public'::regnamespace
       and p.proname in ('iniciar_eliminacion', 'anonimizar_cuenta', 'fk_que_bloquean_auth', 'bloqueo_cuenta', 'sesiones_didit_de', 'registrar_sesiones_didit')),
  'tablas_hu33', jsonb_build_object(
    'estado_cuenta', (to_regclass('public.estado_cuenta') is not null),
    'solicitudes_eliminacion', (to_regclass('public.solicitudes_eliminacion') is not null),
    'filas_estado_cuenta', (select count(*) from public.estado_cuenta),
    'filas_solicitudes_eliminacion', (select count(*) from public.solicitudes_eliminacion)),
  -- (6) Pistas de si la migración 2 llegó a ejecutarse: lo que cambia en historial_estados.cambiado_por y servicios.cancelado_por.
  'fk_historial_cambiado_por', (
    select coalesce(jsonb_agg(c.conname::text), '[]'::jsonb) from pg_constraint c
     where c.contype = 'f' and c.conrelid = 'public.historial_estados'::regclass and c.confrelid = 'auth.users'::regclass)
)) as resultado;
