-- HU15 · F · VERIFICACIÓN (solo lectura, un JSON). Esperado: "todo_ok": true
select jsonb_build_object(
  'check_tipo', (select pg_get_constraintdef(k.oid) from pg_constraint k where k.conrelid = 'public.notificaciones'::regclass and k.conname = 'notificaciones_tipo_check'),
  'checks_de_tipo', (select count(*) from pg_constraint k where k.conrelid = 'public.notificaciones'::regclass and k.contype = 'c' and pg_get_constraintdef(k.oid) like '%tipo%'),
  'todo_ok', (
    (select pg_get_constraintdef(k.oid) from pg_constraint k where k.conrelid = 'public.notificaciones'::regclass and k.conname = 'notificaciones_tipo_check') like '%reporte_aceptado%'
    and (select pg_get_constraintdef(k.oid) from pg_constraint k where k.conrelid = 'public.notificaciones'::regclass and k.conname = 'notificaciones_tipo_check') like '%reporte_enviado%'
    and (select pg_get_constraintdef(k.oid) from pg_constraint k where k.conrelid = 'public.notificaciones'::regclass and k.conname = 'notificaciones_tipo_check') like '%reporte_no_aceptado%'
    and (select count(*) from pg_constraint k where k.conrelid = 'public.notificaciones'::regclass and k.contype = 'c' and pg_get_constraintdef(k.oid) like '%tipo%') = 1
  )
) as verificacion_f;
